"""
Background Generation Task
===========================
Decouples plan generation from the SSE HTTP connection so it runs as a
background asyncio task. If the user closes the tab or refreshes, the
generation continues to completion.

Usage:
    from app.bgtasks.generation import start_generation, stream_events, get_task

    task = start_generation(plan_id=..., workspace_id=..., ...)
    async for event_str in stream_events(str(plan_id)):
        yield event_str
"""

import asyncio
import logging
import time
import uuid
from dataclasses import dataclass, field
from datetime import date
from typing import AsyncGenerator

from app.core.database import async_session_maker
from app.models.plan import Plan
from app.ai.schemas import Classification
from app.ai.config import (
    COMPLEXITY_TARGETS, compute_time_horizon, get_group_target, PHASE_COLORS_STR,
    ENRICHER_BATCH_SIZE_STREAMING,
    TEMP_CLASSIFICATION, TEMP_MODIFICATION, TEMP_STRUCTURE,
)

logger = logging.getLogger("app.bgtasks.generation")

# Default emoji icons per intent (used when pre-selected path skips the Router LLM)
INTENT_ICONS: dict[str, str] = {
    "build": "🔨",
    "launch": "🚀",
    "campaign": "📣",
    "pipeline": "🔄",
    "roadmap": "🗺️",
    "ops": "⚙️",
    "event": "🎉",
    "create": "✏️",
    "learn": "🎓",
    "personal": "🌟",
}

# In-memory registry of running/completed generation tasks.
# Keyed by plan_id (str). Cleaned up after tasks are done for > 10 minutes.
_tasks: dict[str, "GenerationTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes


@dataclass
class GenerationTask:
    plan_id: str
    events: list[dict] = field(default_factory=list)
    done: bool = False
    error: str | None = None
    _asyncio_task: asyncio.Task | None = field(default=None, repr=False)
    _done_at: float | None = field(default=None, repr=False)
    _phase_confirmed: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    _phase_correction: str | None = field(default=None, repr=False)

    def emit(self, event: dict):
        self.events.append(event)


def get_task(plan_id: str) -> GenerationTask | None:
    return _tasks.get(plan_id)


def confirm_phases(plan_id: str, correction: str | None = None) -> bool:
    """Signal confirmation (or correction) of proposed phases for a running task.

    Returns True if a waiting task was found and signalled, False otherwise.
    """
    task = _tasks.get(plan_id)
    if not task or task.done:
        return False
    task._phase_correction = correction
    task._phase_confirmed.set()
    return True


def start_generation(
    plan_id: str,
    workspace_id,
    user_id,
    prompt: str,
    team_size: int | None = None,
    target_date: str | None = None,
    budget: float | None = None,
    currency: str = "USD",
    complexity: str | None = None,
    intent: str | None = None,
    card_target: int | None = None,
) -> GenerationTask:
    """Launch a background generation task. Returns immediately."""
    _cleanup_old_tasks()

    task = GenerationTask(plan_id=plan_id)
    _tasks[plan_id] = task
    task._asyncio_task = asyncio.create_task(
        _run_generation(
            task=task,
            workspace_id=workspace_id,
            user_id=user_id,
            prompt=prompt,
            team_size=team_size,
            target_date=target_date,
            budget=budget,
            currency=currency,
            complexity=complexity,
            intent=intent,
            card_target=card_target,
        )
    )
    return task


async def stream_events(plan_id: str) -> AsyncGenerator[str, None]:
    """
    Async generator that yields SSE-formatted strings from a background task.

    Tracks a cursor into task.events and polls for new events every 100ms.
    Works even if called after the task has already completed (replays all events).
    """
    task = _tasks.get(plan_id)
    if not task:
        return

    cursor = 0
    while True:
        # Yield any new events
        while cursor < len(task.events):
            yield _sse(task.events[cursor])
            cursor += 1

        # If task is done and we've yielded everything, stop
        if task.done:
            break

        # Wait for more events
        await asyncio.sleep(0.1)


async def _run_generation(
    task: GenerationTask,
    workspace_id,
    user_id,
    prompt: str,
    team_size: int | None,
    target_date: str | None,
    budget: float | None,
    currency: str,
    complexity: str | None,
    intent: str | None,
    card_target: int | None,
):
    """
    Runs the full 6-step generation pipeline in the background.

    Uses its own DB session (independent of the HTTP request lifecycle).
    Emits events to task.events instead of yielding SSE strings.
    """
    from app.ai import engine
    from app.ai.agents import (
        RouterAgent,
        EnricherAgent,
        SchedulerAgent,
        ValidatorAgent,
    )
    from app.ai.client import LLMClient
    from app.ai.schemas import EnrichedCard, ArchitectOutput

    async with async_session_maker() as db:
        try:
            plan_id_uuid = task.plan_id

            pipeline_start = time.monotonic()

            # ── Step 1+2a: Classify + Propose Phases (ONE LLM call) ──
            logger.info("[BG] ══ Step 1+2a: Classification + Phase Proposal ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Understanding your plan..."})

            generation_start = time.monotonic()

            from app.ai.domains import get_intent_adapter
            from app.ai.shapes import get_shape_spec

            if complexity and intent:
                # Pre-selected: instant classification + fast phase proposal (Haiku)
                from app.ai.shapes import infer_output_shape

                default_cards, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
                final_card_target = card_target or default_cards
                inferred_shape = infer_output_shape(intent, prompt, complexity)

                classification = Classification(
                    intent=intent,
                    complexity=complexity,
                    certainty="high",
                    time_horizon_days=compute_time_horizon(complexity, target_date),
                    is_work=intent not in ("personal", "learn"),
                    card_target=final_card_target,
                    group_target=default_groups,
                    title=prompt[:100],
                    summary=prompt[:200],
                    assumptions=[],
                    output_shape=inferred_shape,
                    icon=INTENT_ICONS.get(intent, "📋"),
                )

                shape_spec = get_shape_spec(classification.output_shape)
                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else "No domain-specific knowledge available."
                assumptions_block = ""

                _group_target = get_group_target(classification.output_shape, classification.group_target)

                from app.ai.schemas import PhaseProposalOutput
                from app.ai.prompts import PHASE_PROPOSER_SYSTEM

                phase_proposal = await LLMClient().generate_structured(
                    system=PHASE_PROPOSER_SYSTEM.format(
                        prompt=prompt,
                        intent=classification.intent,
                        complexity=classification.complexity,
                        group_target=_group_target,
                        time_horizon_days=classification.time_horizon_days,
                        intent_knowledge=intent_block,
                        assumptions_block=assumptions_block,
                        shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Phases represent: {shape_spec.phase_semantics}\n- Card details should emphasize: {shape_spec.card_detail_focus}",
                        phase_colors=PHASE_COLORS_STR,
                    ),
                    user=f"Propose phases for: {prompt}",
                    output_model=PhaseProposalOutput,
                    temperature=TEMP_STRUCTURE,
                )
                proposed_phases = phase_proposal.phases

                logger.info(f"[BG] Using pre-selected: intent={intent}, complexity={complexity}, cards={final_card_target}")
            else:
                # Normal flow: ONE combined call (classification + phase proposal)
                from app.ai.schemas import ClassificationWithPhases
                from app.ai.prompts import ROUTER_WITH_PHASES_SYSTEM

                user_msg = f"Classify and propose phases for:\n\n{prompt}"
                if team_size:
                    user_msg += f"\n\nTeam size: {team_size}"
                if target_date:
                    user_msg += f"\n\nTarget completion date: {target_date}"

                combined = await LLMClient().generate_structured(
                    system=ROUTER_WITH_PHASES_SYSTEM.format(phase_colors=PHASE_COLORS_STR),
                    user=user_msg,
                    output_model=ClassificationWithPhases,
                    temperature=TEMP_MODIFICATION,
                )

                classification = Classification(
                    intent=combined.intent,
                    complexity=combined.complexity,
                    certainty=combined.certainty,
                    time_horizon_days=combined.time_horizon_days,
                    is_work=combined.is_work,
                    card_target=combined.card_target,
                    group_target=combined.group_target,
                    title=combined.title,
                    summary=combined.summary,
                    assumptions=combined.assumptions,
                    output_shape=combined.output_shape,
                    icon=combined.icon,
                )
                proposed_phases = combined.phases

                shape_spec = get_shape_spec(classification.output_shape)
                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else "No domain-specific knowledge available."
                assumptions_block = ""
                if classification.assumptions:
                    assumptions_block = "ASSUMPTIONS BEING MADE:\n" + "\n".join(
                        f"- {a}" for a in classification.assumptions
                    )

            # For potential phase re-proposals during confirmation
            group_target = get_group_target(classification.output_shape, classification.group_target)

            logger.info(
                f"[BG]   intent={classification.intent}, complexity={classification.complexity}, "
                f"cards={classification.card_target}, groups={classification.group_target}, "
                f"shape={classification.output_shape}, phases={len(proposed_phases)}"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            task.emit({
                "type": "classification",
                "data": {
                    "intent": classification.intent,
                    "complexity": classification.complexity,
                    "title": classification.title,
                    "summary": classification.summary,
                    "card_target": classification.card_target,
                    "group_target": classification.group_target,
                    "assumptions": classification.assumptions,
                    "output_shape": classification.output_shape,
                },
            })

            # ── Phase Confirmation Pause ──
            logger.info("[BG] ══ Phase Confirmation ══")
            import uuid as _uuid

            # Heartbeat keeps SSE alive during user think-time
            confirm_heartbeat_stop = asyncio.Event()

            async def _confirm_heartbeat():
                while not confirm_heartbeat_stop.is_set():
                    await asyncio.sleep(5)
                    if confirm_heartbeat_stop.is_set():
                        break
                    elapsed = int(time.monotonic() - generation_start)
                    task.emit({
                        "type": "heartbeat",
                        "data": {"elapsed_seconds": elapsed},
                    })

            confirm_heartbeat_task = asyncio.create_task(_confirm_heartbeat())
            try:
                while True:
                    task.emit({
                        "type": "phases_proposed",
                        "data": {
                            "phases": [
                                {
                                    "name": p.name,
                                    "slug": p.slug,
                                    "color": p.color,
                                    "description": p.description,
                                }
                                for p in proposed_phases
                            ],
                            "classification": {
                                "title": classification.title,
                                "summary": classification.summary,
                                "assumptions": classification.assumptions,
                                "output_shape": classification.output_shape,
                            },
                        },
                    })

                    task._phase_confirmed.clear()
                    task._phase_correction = None

                    try:
                        await asyncio.wait_for(task._phase_confirmed.wait(), timeout=600)
                    except asyncio.TimeoutError:
                        raise Exception("Phase confirmation timed out after 10 minutes")

                    if task._phase_correction:
                        logger.info(f"[BG]   Phase correction: {task._phase_correction!r}")
                        task.emit({"type": "status", "message": "Adjusting phases..."})
                        from app.ai.prompts import PHASE_PROPOSER_SYSTEM
                        from app.ai.schemas import PhaseProposalOutput
                        phase_proposal = await LLMClient().generate_structured(
                            system=PHASE_PROPOSER_SYSTEM.format(
                                prompt=f"{prompt}\n\nPHASE CORRECTION FROM USER: {task._phase_correction}",
                                intent=classification.intent,
                                complexity=classification.complexity,
                                group_target=group_target,
                                time_horizon_days=classification.time_horizon_days,
                                intent_knowledge=intent_block,
                                assumptions_block=assumptions_block,
                                shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Phases represent: {shape_spec.phase_semantics}\n- Card details should emphasize: {shape_spec.card_detail_focus}",
                                phase_colors=PHASE_COLORS_STR,
                            ),
                            user=f"Propose phases for: {prompt}\n\nUser correction: {task._phase_correction}",
                            output_model=PhaseProposalOutput,
                            temperature=TEMP_STRUCTURE,
                        )
                        proposed_phases = phase_proposal.phases
                        logger.info(f"[BG]   Re-proposed {len(proposed_phases)} phases")
                        continue
                    else:
                        logger.info("[BG]   Phases confirmed")
                        break
            finally:
                confirm_heartbeat_stop.set()
                confirm_heartbeat_task.cancel()
                try:
                    await confirm_heartbeat_task
                except asyncio.CancelledError:
                    pass

            # Build phase ID map from confirmed phases
            phase_id_map: dict[str, str] = {}
            for phase in proposed_phases:
                phase_id_map[phase.slug] = str(_uuid.uuid4())
            slug_to_phase_id = phase_id_map

            task.emit({
                "type": "phases_confirmed",
                "data": {
                    "phases": [
                        {
                            "id": phase_id_map[p.slug],
                            "name": p.name,
                            "slug": p.slug,
                            "color": p.color,
                            "description": p.description,
                        }
                        for p in proposed_phases
                    ],
                },
            })

            # Emit phases — columns appear on the board
            for phase in proposed_phases:
                task.emit({
                    "type": "phase",
                    "data": {
                        "id": phase_id_map[phase.slug],
                        "name": phase.name,
                        "slug": phase.slug,
                        "color": phase.color,
                        "description": phase.description,
                    },
                })

            # ── Step 2b: Parallel Per-Phase Card Skeletons ──
            logger.info("[BG] ══ Step 2b: Card Skeletons (parallel per-phase) ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Generating cards..."})

            from app.ai.schemas import CardSkeletonOutput
            from app.ai.prompts import CARD_SKELETON_PHASE_SYSTEM

            # Distribute card target across phases (roughly equal, min 3 per phase)
            num_phases = len(proposed_phases)
            base_per_phase = max(3, classification.card_target // num_phases)
            remainder = max(0, classification.card_target - (base_per_phase * num_phases))

            # Build the full phase list string (shared context for all parallel calls)
            all_phases_block = "\n".join(
                f"- {p.name} (slug: {p.slug}) — {p.description}"
                for p in proposed_phases
            )

            shape_guidance = (
                f"OUTPUT SHAPE: {shape_spec.name}\n"
                f"- Phases represent: {shape_spec.phase_semantics}\n"
                f"- Card details should emphasize: {shape_spec.card_detail_focus}"
            )

            skeleton_semaphore = asyncio.Semaphore(num_phases)  # all phases in parallel

            async def _generate_phase_cards(idx: int, phase) -> list:
                """Generate card skeletons for a single phase."""
                # First phases get +1 card to absorb remainder
                phase_target = base_per_phase + (1 if idx < remainder else 0)

                async with skeleton_semaphore:
                    result = await LLMClient().generate_structured(
                        system=CARD_SKELETON_PHASE_SYSTEM.format(
                            prompt=prompt,
                            intent=classification.intent,
                            complexity=classification.complexity,
                            time_horizon_days=classification.time_horizon_days,
                            intent_knowledge=intent_block,
                            shape_guidance=shape_guidance,
                            all_phases_block=all_phases_block,
                            target_phase_name=phase.name,
                            target_phase_slug=phase.slug,
                            target_phase_description=phase.description,
                            phase_card_target=phase_target,
                        ),
                        user=f"Generate {phase_target} card titles for phase \"{phase.name}\" in the project: {prompt}",
                        output_model=CardSkeletonOutput,
                        temperature=TEMP_STRUCTURE,
                    )
                    # Force correct phase_slug on all cards (defensive)
                    from app.ai.schemas import CardSkeleton
                    cards = []
                    for card in result.cards:
                        cards.append(CardSkeleton(
                            title=card.title,
                            phase_slug=phase.slug,
                            order=card.order,
                        ))
                    logger.info(f"[BG]   Phase '{phase.name}': {len(cards)} cards")
                    return cards

            phase_results = await asyncio.gather(
                *[_generate_phase_cards(idx, phase) for idx, phase in enumerate(proposed_phases)],
                return_exceptions=True,
            )

            # Merge results, assign global ordering
            all_skeleton_cards = []
            for idx, result in enumerate(phase_results):
                if isinstance(result, Exception):
                    logger.error(f"[BG]   Phase {idx} skeleton failed: {result}")
                else:
                    all_skeleton_cards.extend(result)

            # Re-number order globally (1-based, phase-by-phase)
            for i, card in enumerate(all_skeleton_cards):
                card.order = i + 1

            # Deduplicate titles (keep first occurrence)
            seen_titles: set[str] = set()
            unique_cards = []
            for card in all_skeleton_cards:
                key = card.title.lower().strip()
                if key not in seen_titles:
                    seen_titles.add(key)
                    unique_cards.append(card)
            all_skeleton_cards = unique_cards

            # Check for empty phases and retry (max 1 retry per empty phase)
            phases_with_cards = {card.phase_slug for card in all_skeleton_cards}
            empty_phases = [p for p in proposed_phases if p.slug not in phases_with_cards]

            if empty_phases:
                logger.warning(f"[BG]   {len(empty_phases)} empty phases detected, retrying: {[p.name for p in empty_phases]}")
                retry_tasks = []
                for ep in empty_phases:
                    ep_idx = next(i for i, p in enumerate(proposed_phases) if p.slug == ep.slug)
                    retry_tasks.append(_generate_phase_cards(ep_idx, ep))

                retry_results = await asyncio.gather(*retry_tasks, return_exceptions=True)
                for idx, result in enumerate(retry_results):
                    if isinstance(result, Exception):
                        logger.error(f"[BG]   Retry for phase '{empty_phases[idx].name}' also failed: {result}")
                    elif result:
                        all_skeleton_cards.extend(result)
                        logger.info(f"[BG]   Retry for phase '{empty_phases[idx].name}': {len(result)} cards")

                # Re-number order globally after retry
                for i, card in enumerate(all_skeleton_cards):
                    card.order = i + 1

                # Re-deduplicate
                seen_titles = set()
                unique_cards = []
                for card in all_skeleton_cards:
                    key = card.title.lower().strip()
                    if key not in seen_titles:
                        seen_titles.add(key)
                        unique_cards.append(card)
                all_skeleton_cards = unique_cards

            # Final safety net: create fallback skeleton cards for any still-empty phases
            phases_with_cards = {card.phase_slug for card in all_skeleton_cards}
            still_empty_phases = [p for p in proposed_phases if p.slug not in phases_with_cards]
            if still_empty_phases:
                from app.ai.schemas import CardSkeleton
                fallback_order = len(all_skeleton_cards) + 1
                for ep in still_empty_phases:
                    logger.warning(f"[BG]   Phase '{ep.name}' has no cards after retry — creating fallback skeleton")
                    all_skeleton_cards.append(CardSkeleton(
                        title=f"Plan {ep.name} activities",
                        phase_slug=ep.slug,
                        order=fallback_order,
                    ))
                    fallback_order += 1

            # Build ArchitectOutput for downstream compatibility
            skeleton = ArchitectOutput(phases=proposed_phases, cards=all_skeleton_cards)

            logger.info(
                f"[BG]   Total: {len(skeleton.cards)} card skeletons across {num_phases} phases"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # Emit skeleton cards — titles appear on the board
            for card in skeleton.cards:
                task.emit({
                    "type": "card",
                    "data": {
                        "title": card.title,
                        "phase_id": slug_to_phase_id.get(card.phase_slug),
                        "priority": None,
                        "status": None,
                        "estimate_hours": None,
                        "tags": [],
                    },
                })

            # ── Step 2c: Enricher (full card details, ~15-20s) ──
            logger.info("[BG] ══ Step 2c: Enrichment ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Adding details and estimates..."})

            # Run heartbeat concurrently during enrichment
            heartbeat_stop = asyncio.Event()

            async def _heartbeat():
                while not heartbeat_stop.is_set():
                    await asyncio.sleep(3)
                    if heartbeat_stop.is_set():
                        break
                    elapsed = int(time.monotonic() - generation_start)
                    task.emit({
                        "type": "heartbeat",
                        "data": {"elapsed_seconds": elapsed},
                    })

            heartbeat_task = asyncio.create_task(_heartbeat())
            try:
                enricher_agent = EnricherAgent(client=LLMClient(timeout=180.0))
                enricher_agent.BATCH_SIZE = ENRICHER_BATCH_SIZE_STREAMING

                # Build enricher system prompt (replicates EnricherAgent.run)
                from app.ai.schemas import EnricherOutput
                from app.ai.prompts import ENRICHER_SYSTEM
                from app.ai.domains import get_intent_adapter

                shape_guidance = (
                    f"OUTPUT SHAPE: {shape_spec.name}\n"
                    f"- Phases represent: {shape_spec.phase_semantics}\n"
                    f"- Card details should emphasize: {shape_spec.card_detail_focus}"
                )

                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else ""
                skeletons_list = [s.model_dump() for s in skeleton.cards]
                skeleton_list_str = "\n".join(
                    f"{s['order']}. [{s['phase_slug']}] {s['title']}" for s in skeletons_list
                )
                enricher_system = ENRICHER_SYSTEM.format(
                    prompt=prompt,
                    intent=classification.intent,
                    card_count=classification.card_target,
                    time_horizon_days=classification.time_horizon_days,
                    is_work=classification.is_work,
                    skeleton_list=skeleton_list_str,
                    intent_knowledge=intent_block,
                    shape_guidance=shape_guidance,
                )
                all_titles = [s["title"] for s in skeletons_list]

                # Create batches of 5
                batches = []
                for i in range(0, len(skeletons_list), enricher_agent.BATCH_SIZE):
                    batches.append(skeletons_list[i:i + enricher_agent.BATCH_SIZE])

                logger.info(f"[BG]   Processing {len(skeletons_list)} cards in {len(batches)} parallel batches (batch_size={enricher_agent.BATCH_SIZE})")

                # Each batch enriches + emits card_enriched when done
                async def _enrich_and_emit(idx: int, batch: list[dict]) -> list[EnrichedCard]:
                    batch_titles = [s["title"] for s in batch]
                    logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: starting enrichment for {len(batch)} cards")
                    enriched_ok = False
                    try:
                        batch_cards = await enricher_agent._enrich_single_batch(
                            enricher_system, prompt, batch, all_titles, idx
                        )
                        logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: enriched {len(batch_cards)} cards")
                        enriched_ok = True
                        return batch_cards
                    except Exception as e:
                        logger.warning(
                            f"[BG]   Batch {idx + 1}/{len(batches)} failed: {type(e).__name__}: {e}",
                            exc_info=True,
                        )
                        return []
                    finally:
                        # Always emit — cards should glow whether enrichment succeeded or not
                        if not enriched_ok:
                            logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: emitting card_enriched despite failure (fallback will fill gaps)")
                        task.emit({
                            "type": "card_enriched",
                            "data": {"titles": batch_titles},
                        })

                results = await asyncio.gather(
                    *[_enrich_and_emit(idx, batch) for idx, batch in enumerate(batches)]
                )
                all_enriched: list[EnrichedCard] = []
                for batch_cards in results:
                    all_enriched.extend(batch_cards)

                enricher_result = EnricherOutput(cards=all_enriched)
                logger.info(
                    f"[BG]   Enricher returned {len(enricher_result.cards)}/{len(skeleton.cards)} cards"
                )
                logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")
            finally:
                heartbeat_stop.set()
                heartbeat_task.cancel()
                try:
                    await heartbeat_task
                except asyncio.CancelledError:
                    pass

            # Use enriched cards for the rest of the pipeline.
            # If enrichment failed (partially or fully), fill gaps from skeletons
            # so the plan still saves with at least titles and phases.
            enriched_cards = enricher_result.cards

            # After enrichment, coerce phase_slugs back to skeleton ground truth
            title_to_skeleton_slug = {
                s.title.lower().strip(): s.phase_slug for s in skeleton.cards
            }
            valid_slugs = set(slug_to_phase_id.keys())

            for ec in enriched_cards:
                if ec.phase_slug not in valid_slugs:
                    correct_slug = title_to_skeleton_slug.get(ec.title.lower().strip())
                    if correct_slug:
                        logger.warning(f"[BG] Coerced phase_slug '{ec.phase_slug}' → '{correct_slug}' for card '{ec.title}'")
                        ec.phase_slug = correct_slug
                    else:
                        # Card title was also changed by enricher — assign to first phase
                        logger.warning(f"[BG] Unknown slug '{ec.phase_slug}' for card '{ec.title}', assigning to first phase")
                        ec.phase_slug = proposed_phases[0].slug

            if len(enriched_cards) < len(skeleton.cards):
                from app.ai.config import FALLBACK_ESTIMATE_HOURS
                fallback_hours = FALLBACK_ESTIMATE_HOURS.get(classification.complexity, 4.0)
                fallback_count = len(skeleton.cards) - len(enriched_cards)
                logger.warning(f"[BG]   {fallback_count} cards missing enrichment — filling from skeletons (estimate={fallback_hours}h)")
                enriched_titles = {c.title.lower().strip() for c in enriched_cards}
                for skel in skeleton.cards:
                    if skel.title.lower().strip() not in enriched_titles:
                        logger.warning(f"[BG] Enrichment missing card '{skel.title}', using skeleton fallback")
                        enriched_cards.append(EnrichedCard(
                            title=skel.title,
                            description=f"Complete the task: {skel.title}.",
                            phase_slug=skel.phase_slug,
                            order=skel.order,
                            status="todo",
                            priority="medium",
                            tags=["needs-detail"],
                            estimate_hours=fallback_hours,
                            blocked_by_titles=[],
                            checklist=[],
                            acceptance_criteria=[],
                            role=None,
                            attachment_hints=[],
                        ))

            # Final validation: ensure every phase has at least 1 enriched card
            enriched_phase_slugs = {ec.phase_slug for ec in enriched_cards}
            for phase in proposed_phases:
                if phase.slug not in enriched_phase_slugs:
                    from app.ai.config import FALLBACK_ESTIMATE_HOURS
                    _fb_hours = FALLBACK_ESTIMATE_HOURS.get(classification.complexity, 4.0)
                    logger.warning(f"[BG]   Phase '{phase.name}' has no enriched cards — creating minimal fallback")
                    enriched_cards.append(EnrichedCard(
                        title=f"Plan {phase.name} activities",
                        description=f"Plan and execute activities for the {phase.name} phase.",
                        phase_slug=phase.slug,
                        order=len(enriched_cards) + 1,
                        status="todo",
                        priority="medium",
                        tags=["needs-detail"],
                        estimate_hours=_fb_hours,
                        blocked_by_titles=[],
                        checklist=[],
                        acceptance_criteria=[],
                        role=None,
                        attachment_hints=[],
                    ))

            # ── Step 3: Schedule ──
            logger.info("[BG] ══ Step 3: Schedule ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Scheduling timeline..."})

            title_to_id: dict[str, str] = {}
            card_data_list: list[dict] = []
            for ec in enriched_cards:
                card_id = str(uuid.uuid4())
                title_to_id[ec.title.lower().strip()] = card_id
                card_data_list.append({
                    "id": card_id,
                    "title": ec.title,
                    "description": ec.description,
                    "phase": ec.phase_slug,
                    "order": ec.order,
                    "status": ec.status,
                    "priority": ec.priority,
                    "tags": ec.tags,
                    "estimate_hours": ec.estimate_hours,
                    "blocked_by_titles": ec.blocked_by_titles,
                    "checklist": [i.model_dump() for i in ec.checklist],
                    "acceptance_criteria": ec.acceptance_criteria,
                    "role": ec.role,
                    "attachment_hints": [h.model_dump() for h in ec.attachment_hints],
                })

            dependencies: list[tuple[str, str]] = []
            for cd in card_data_list:
                for dep_title in cd["blocked_by_titles"]:
                    dep_id = title_to_id.get(dep_title.lower().strip())
                    if dep_id and dep_id != cd["id"]:
                        dependencies.append((cd["id"], dep_id))

            estimates = {cd["id"]: cd["estimate_hours"] for cd in card_data_list}
            scheduler_agent = SchedulerAgent()
            sched_result = await scheduler_agent.run(
                card_ids=[cd["id"] for cd in card_data_list],
                estimates=estimates,
                dependencies=dependencies,
                plan_start=date.today(),
                is_work=classification.is_work,
                scheduler_mode=shape_spec.scheduler_mode,
            )

            logger.info(
                f"[BG]   Scheduled {len(card_data_list)} cards, "
                f"{sched_result.get('duration_days', '?')} days, "
                f"critical path={len(sched_result.get('critical_path', []))} cards"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            for cd in card_data_list:
                sched = sched_result["schedule"].get(cd["id"], {})
                cd["start_day"] = sched.get("start_day")
                cd["end_day"] = sched.get("end_day")
                cd["due_date"] = sched.get("due_date")

            cp_set = set(sched_result["critical_path"])
            for cd in card_data_list:
                if cd["id"] in cp_set and "critical-path" not in cd["tags"]:
                    cd["tags"].append("critical-path")

            # ── Step 4: Validate ──
            logger.info("[BG] ══ Step 4: Validate ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Validating plan quality..."})
            validator_agent = ValidatorAgent()
            validation = await validator_agent.run(
                cards=card_data_list,
                phases=[p.model_dump() for p in skeleton.phases],
                classification=classification,
                dag_issues=sched_result.get("dag_issues", []),
                output_shape=classification.output_shape,
            )
            logger.info(
                f"[BG]   Score={validation.score}, "
                f"warnings={len(validation.warnings)}, "
                f"risks={len(validation.risks)}"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # ── Step 5: Write to DB ──
            logger.info("[BG] ══ Step 5: Save ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Saving plan..."})
            plan = await engine._write_plan_to_db(
                db=db,
                workspace_id=workspace_id,
                user_id=user_id,
                prompt=prompt,
                classification=classification,
                phases=skeleton.phases,
                card_data_list=card_data_list,
                dependencies=dependencies,
                sched_result=sched_result,
                validation=validation,
                budget=budget,
                currency=currency,
                existing_plan_id=plan_id_uuid,
                phase_id_map=phase_id_map,
            )

            logger.info(f"[BG]   Plan saved: {plan.id}")
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # ── Complete ──
            logger.info("[BG] ══ Complete ══")
            logger.info(f"[BG]   Total pipeline: {time.monotonic() - pipeline_start:.1f}s")
            total_hours = sum(cd.get("estimate_hours", 0) for cd in card_data_list)
            phase_names = [p.name for p in skeleton.phases]

            task.emit({
                "type": "complete",
                "data": {
                    "plan_id": str(plan.id),
                    "title": plan.name,
                    "description": plan.description,
                    "total_cards": len(card_data_list),
                    "total_hours": round(total_hours, 1),
                    "duration_days": sched_result.get("duration_days", 0),
                    "start_date": sched_result["start_date"].isoformat() if sched_result.get("start_date") else None,
                    "end_date": sched_result["end_date"].isoformat() if sched_result.get("end_date") else None,
                    "score": validation.score,
                    "groups": phase_names,
                    "warnings": validation.warnings,
                    "risks": validation.risks,
                },
            })

        except Exception as e:
            logger.error(f"[BG] Generation failed for plan {task.plan_id}: {e}", exc_info=True)
            # Mark plan as failed in the DB
            try:
                plan = await db.get(Plan, task.plan_id)
                if plan and plan.status == "generating":
                    plan.status = "failed"
                    await db.commit()
            except Exception:
                logger.error(f"[BG] Failed to mark plan {task.plan_id} as failed", exc_info=True)
            task.emit({"type": "error", "message": str(e)})
            task.error = str(e)
        finally:
            task.done = True
            task._done_at = time.monotonic()


def _cleanup_old_tasks():
    """Remove completed tasks older than _CLEANUP_AGE_SECONDS from the registry."""
    now = time.monotonic()
    stale = [
        pid for pid, t in _tasks.items()
        if t.done and t._done_at and (now - t._done_at) > _CLEANUP_AGE_SECONDS
    ]
    for pid in stale:
        del _tasks[pid]


def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    import json
    return f"data: {json.dumps(data)}\n\n"
