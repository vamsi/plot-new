"""
Background Generation Task
===========================
Decouples plot generation from the SSE HTTP connection so it runs as a
background asyncio task. If the user closes the tab or refreshes, the
generation continues to completion.

Usage:
    from app.bgtasks.generation import start_generation, stream_events, get_task

    task = start_generation(plot_id=..., user_id=..., ...)
    async for event_str in stream_events(str(plot_id)):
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
from app.models.plot import Plot
from app.ai.schemas import Classification
from app.ai.client import track_usage, record_llm_usage, UsageTracker
from app.ai.config import (
    COMPLEXITY_TARGETS, compute_time_horizon, get_group_target, PHASE_COLORS_STR,
    ENRICHER_BATCH_SIZE_STREAMING, ENRICHER_MAX_CONCURRENT, SKELETON_MAX_CONCURRENT,
    MAX_TOKENS_ROUTER_WITH_PHASES, MAX_TOKENS_PHASE_PROPOSAL,
    MAX_TOKENS_SKELETON_PHASE,
    TEMP_CLASSIFICATION, TEMP_MODIFICATION, TEMP_STRUCTURE,
)

from app.models.task import Task as TaskModel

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
# Keyed by plot_id (str). Cleaned up after tasks are done for > 10 minutes.
_tasks: dict[str, "GenerationTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes


@dataclass
class GenerationTask:
    plot_id: str
    events: list[dict] = field(default_factory=list)
    done: bool = False
    error: str | None = None
    _asyncio_task: asyncio.Task | None = field(default=None, repr=False)
    _done_at: float | None = field(default=None, repr=False)
    _phase_confirmed: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    _phase_correction: str | None = field(default=None, repr=False)
    _new_event: asyncio.Event = field(default_factory=asyncio.Event, repr=False)

    def emit(self, event: dict):
        self.events.append(event)
        self._new_event.set()


def get_task(plot_id: str) -> GenerationTask | None:
    return _tasks.get(plot_id)


def confirm_phases(plot_id: str, correction: str | None = None) -> bool:
    """Signal confirmation (or correction) of proposed phases for a running task.

    Returns True if a waiting task was found and signalled, False otherwise.
    """
    task = _tasks.get(plot_id)
    if not task or task.done:
        return False
    task._phase_correction = correction
    task._phase_confirmed.set()
    return True


def start_generation(
    plot_id: str,
    user_id,
    prompt: str,
    team_size: int | None = None,
    target_date: str | None = None,
    complexity: str | None = None,
    intent: str | None = None,
    task_target: int | None = None,
) -> GenerationTask:
    """Launch a background generation task. Returns immediately."""
    _cleanup_old_tasks()

    task = GenerationTask(plot_id=plot_id)
    _tasks[plot_id] = task
    task._asyncio_task = asyncio.create_task(
        _run_generation(
            task=task,
            user_id=user_id,
            prompt=prompt,
            team_size=team_size,
            target_date=target_date,
            complexity=complexity,
            intent=intent,
            task_target=task_target,
        )
    )
    return task


async def stream_events(plot_id: str) -> AsyncGenerator[str, None]:
    """
    Async generator that yields SSE-formatted strings from a background task.

    Tracks a cursor into task.events and wakes instantly when new events arrive.
    Works even if called after the task has already completed (replays all events).
    """
    task = _tasks.get(plot_id)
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

        # Wait for signal from emit() instead of polling
        task._new_event.clear()
        # Double-check after clearing — avoid race where emit() fires between
        # the while-check and the clear()
        if cursor < len(task.events):
            continue
        await task._new_event.wait()


async def _run_generation(
    task: GenerationTask,
    user_id,
    prompt: str,
    team_size: int | None,
    target_date: str | None,
    complexity: str | None,
    intent: str | None,
    task_target: int | None,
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
    from app.ai.schemas import EnrichedTask, ArchitectOutput

    # Shared LLM client so we can read .model / .provider for usage records
    _llm = LLMClient()

    async with async_session_maker() as db:
        try:
            plot_id_uuid = task.plot_id
            # Collect usage data from all LLM calls for bulk recording at the end
            _usage_entries: list[tuple[str, UsageTracker]] = []  # (request_type, tracker)

            # Fetch user preference memories for injection into prompts
            from app.services.agent_memory import get_memory_context
            memory_context = await get_memory_context(db, user_id)

            pipeline_start = time.monotonic()

            # ── Step 1+2a: Classify + Propose Phases (ONE LLM call) ──
            logger.info("[BG] ══ Step 1+2a: Classification + Phase Proposal ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Understanding your plot..."})

            generation_start = time.monotonic()

            from app.ai.domains import get_intent_adapter
            from app.ai.shapes import get_shape_spec

            if complexity and intent:
                # Pre-selected: instant classification + fast phase proposal (Haiku)
                from app.ai.shapes import infer_output_shape

                default_tasks, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
                final_task_target = task_target or default_tasks
                inferred_shape = infer_output_shape(intent, prompt, complexity)

                classification = Classification(
                    intent=intent,
                    complexity=complexity,
                    certainty="high",
                    time_horizon_days=compute_time_horizon(complexity, target_date),
                    is_work=intent not in ("personal", "learn"),
                    task_target=final_task_target,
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

                with track_usage() as _t_classify:
                    phase_proposal = await _llm.generate_structured(
                        system=PHASE_PROPOSER_SYSTEM.format(
                            prompt=prompt,
                            intent=classification.intent,
                            complexity=classification.complexity,
                            group_target=_group_target,
                            time_horizon_days=classification.time_horizon_days,
                            intent_knowledge=intent_block,
                            assumptions_block=assumptions_block,
                            shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Phases represent: {shape_spec.phase_semantics}\n- Task details should emphasize: {shape_spec.task_detail_focus}",
                            phase_colors=PHASE_COLORS_STR,
                        ),
                        user=f"Propose phases for: {prompt}",
                        output_model=PhaseProposalOutput,
                        max_tokens=MAX_TOKENS_PHASE_PROPOSAL,
                        temperature=TEMP_STRUCTURE,
                    )
                _usage_entries.append(("plot_generation:classify", _t_classify))
                proposed_phases = phase_proposal.phases
                proposed_custom_properties = getattr(phase_proposal, "custom_properties", []) or []

                logger.info(f"[BG] Using pre-selected: intent={intent}, complexity={complexity}, tasks={final_task_target}")
            else:
                # Normal flow: ONE combined call (classification + phase proposal)
                from app.ai.schemas import ClassificationWithPhases
                from app.ai.prompts import ROUTER_WITH_PHASES_SYSTEM

                user_msg = f"Classify and propose phases for:\n\n{prompt}"
                if team_size:
                    user_msg += f"\n\nTeam size: {team_size}"
                if target_date:
                    user_msg += f"\n\nTarget completion date: {target_date}"

                with track_usage() as _t_classify:
                    combined = await _llm.generate_structured(
                        system=ROUTER_WITH_PHASES_SYSTEM.format(phase_colors=PHASE_COLORS_STR),
                        user=user_msg,
                        output_model=ClassificationWithPhases,
                        max_tokens=MAX_TOKENS_ROUTER_WITH_PHASES,
                        temperature=TEMP_MODIFICATION,
                    )
                _usage_entries.append(("plot_generation:classify", _t_classify))

                classification = Classification(
                    intent=combined.intent,
                    complexity=combined.complexity,
                    certainty=combined.certainty,
                    time_horizon_days=combined.time_horizon_days,
                    is_work=combined.is_work,
                    task_target=combined.task_target,
                    group_target=combined.group_target,
                    title=combined.title,
                    summary=combined.summary,
                    assumptions=combined.assumptions,
                    output_shape=combined.output_shape,
                    icon=combined.icon,
                )
                proposed_phases = combined.phases
                proposed_custom_properties = getattr(combined, "custom_properties", []) or []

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
                f"tasks={classification.task_target}, groups={classification.group_target}, "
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
                    "task_target": classification.task_target,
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
                        with track_usage() as _t_correct:
                            phase_proposal = await _llm.generate_structured(
                                system=PHASE_PROPOSER_SYSTEM.format(
                                    prompt=f"{prompt}\n\nPHASE CORRECTION FROM USER: {task._phase_correction}",
                                    intent=classification.intent,
                                    complexity=classification.complexity,
                                    group_target=group_target,
                                    time_horizon_days=classification.time_horizon_days,
                                    intent_knowledge=intent_block,
                                    assumptions_block=assumptions_block,
                                    shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Phases represent: {shape_spec.phase_semantics}\n- Task details should emphasize: {shape_spec.task_detail_focus}",
                                    phase_colors=PHASE_COLORS_STR,
                                ),
                                user=f"Propose phases for: {prompt}\n\nUser correction: {task._phase_correction}",
                                output_model=PhaseProposalOutput,
                                max_tokens=MAX_TOKENS_PHASE_PROPOSAL,
                                temperature=TEMP_STRUCTURE,
                            )
                        _usage_entries.append(("plot_generation:phase_correct", _t_correct))
                        proposed_phases = phase_proposal.phases
                        proposed_custom_properties = getattr(phase_proposal, "custom_properties", []) or []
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

            # ── Step 2b: Parallel Per-Phase Task Skeletons ──
            logger.info("[BG] ══ Step 2b: Task Skeletons (parallel per-phase) ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Generating tasks..."})

            from app.ai.schemas import TaskSkeletonOutput
            from app.ai.prompts import TASK_SKELETON_PHASE_SYSTEM

            # Distribute task target across phases (roughly equal, min 3 per phase)
            num_phases = len(proposed_phases)
            base_per_phase = max(3, classification.task_target // num_phases)
            remainder = max(0, classification.task_target - (base_per_phase * num_phases))

            # Build the full phase list string (shared context for all parallel calls)
            all_phases_block = "\n".join(
                f"- {p.name} (slug: {p.slug}) — {p.description}"
                for p in proposed_phases
            )

            shape_guidance = (
                f"OUTPUT SHAPE: {shape_spec.name}\n"
                f"- Phases represent: {shape_spec.phase_semantics}\n"
                f"- Task details should emphasize: {shape_spec.task_detail_focus}"
            )

            skeleton_parallelism = max(1, min(num_phases, SKELETON_MAX_CONCURRENT))
            skeleton_semaphore = asyncio.Semaphore(skeleton_parallelism)

            _skeleton_trackers: list[UsageTracker] = []

            async def _generate_phase_tasks(idx: int, phase) -> list:
                """Generate task skeletons for a single phase."""
                # First phases get +1 task to absorb remainder
                phase_target = base_per_phase + (1 if idx < remainder else 0)

                async with skeleton_semaphore:
                    _skel_t0 = time.monotonic()
                    with track_usage() as _t_skel:
                        result = await _llm.generate_structured(
                            system=TASK_SKELETON_PHASE_SYSTEM.format(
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
                                phase_task_target=phase_target,
                            ),
                            user=f"Generate {phase_target} task titles for phase \"{phase.name}\" in the project: {prompt}",
                            output_model=TaskSkeletonOutput,
                            max_tokens=MAX_TOKENS_SKELETON_PHASE,
                            temperature=TEMP_STRUCTURE,
                        )
                    _skeleton_trackers.append(_t_skel)
                    logger.info(f"[BG]   Phase '{phase.name}' skeleton LLM call: {time.monotonic() - _skel_t0:.1f}s")
                    # Force correct phase_slug on all tasks (defensive)
                    from app.ai.schemas import TaskSkeleton
                    tasks = []
                    for t in result.tasks:
                        tasks.append(TaskSkeleton(
                            title=t.title,
                            phase_slug=phase.slug,
                            order=t.order,
                        ))
                    logger.info(f"[BG]   Phase '{phase.name}': {len(tasks)} tasks")
                    return tasks

            phase_results = await asyncio.gather(
                *[_generate_phase_tasks(idx, phase) for idx, phase in enumerate(proposed_phases)],
                return_exceptions=True,
            )

            # Merge skeleton usage trackers into a single combined tracker
            _combined_skel = UsageTracker()
            _total_skel_ms = 0
            for _st in _skeleton_trackers:
                _combined_skel.records.extend(_st.records)
                if _st.latency_ms is not None:
                    _total_skel_ms += _st.latency_ms
            _combined_skel._end_time = _combined_skel._start_time + (_total_skel_ms / 1000.0)
            _usage_entries.append(("plot_generation:skeleton", _combined_skel))

            # Merge results, assign global ordering
            all_skeleton_tasks = []
            for idx, result in enumerate(phase_results):
                if isinstance(result, Exception):
                    logger.error(f"[BG]   Phase {idx} skeleton failed: {result}")
                else:
                    all_skeleton_tasks.extend(result)

            # Re-number order globally (1-based, phase-by-phase)
            for i, t in enumerate(all_skeleton_tasks):
                t.order = i + 1

            # Deduplicate titles (keep first occurrence)
            seen_titles: set[str] = set()
            unique_tasks = []
            for t in all_skeleton_tasks:
                key = t.title.lower().strip()
                if key not in seen_titles:
                    seen_titles.add(key)
                    unique_tasks.append(t)
            all_skeleton_tasks = unique_tasks

            # Check for empty phases and retry (max 1 retry per empty phase)
            phases_with_tasks = {t.phase_slug for t in all_skeleton_tasks}
            empty_phases = [p for p in proposed_phases if p.slug not in phases_with_tasks]

            if empty_phases:
                logger.warning(f"[BG]   {len(empty_phases)} empty phases detected, retrying: {[p.name for p in empty_phases]}")
                retry_jobs = []
                for ep in empty_phases:
                    ep_idx = next(i for i, p in enumerate(proposed_phases) if p.slug == ep.slug)
                    retry_jobs.append(_generate_phase_tasks(ep_idx, ep))

                retry_results = await asyncio.gather(*retry_jobs, return_exceptions=True)
                for idx, result in enumerate(retry_results):
                    if isinstance(result, Exception):
                        logger.error(f"[BG]   Retry for phase '{empty_phases[idx].name}' also failed: {result}")
                    elif result:
                        all_skeleton_tasks.extend(result)
                        logger.info(f"[BG]   Retry for phase '{empty_phases[idx].name}': {len(result)} tasks")

                # Re-number order globally after retry
                for i, t in enumerate(all_skeleton_tasks):
                    t.order = i + 1

                # Re-deduplicate
                seen_titles = set()
                unique_tasks = []
                for t in all_skeleton_tasks:
                    key = t.title.lower().strip()
                    if key not in seen_titles:
                        seen_titles.add(key)
                        unique_tasks.append(t)
                all_skeleton_tasks = unique_tasks

            # Final safety net: create fallback skeleton tasks for any still-empty phases
            phases_with_tasks = {t.phase_slug for t in all_skeleton_tasks}
            still_empty_phases = [p for p in proposed_phases if p.slug not in phases_with_tasks]
            if still_empty_phases:
                from app.ai.schemas import TaskSkeleton
                fallback_order = len(all_skeleton_tasks) + 1
                for ep in still_empty_phases:
                    logger.warning(f"[BG]   Phase '{ep.name}' has no tasks after retry — creating fallback skeleton")
                    all_skeleton_tasks.append(TaskSkeleton(
                        title=f"Plan {ep.name} activities",
                        phase_slug=ep.slug,
                        order=fallback_order,
                    ))
                    fallback_order += 1

            # Build ArchitectOutput for downstream compatibility
            skeleton = ArchitectOutput(phases=proposed_phases, tasks=all_skeleton_tasks)

            logger.info(
                f"[BG]   Total: {len(skeleton.tasks)} task skeletons across {num_phases} phases"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # Emit skeleton tasks — titles appear on the board
            for skel_task in skeleton.tasks:
                task.emit({
                    "type": "task",
                    "data": {
                        "title": skel_task.title,
                        "phase_id": slug_to_phase_id.get(skel_task.phase_slug),
                        "priority": None,
                        "status": None,
                        "estimate_hours": None,
                    },
                })

            # ── Step 2c: Enricher (full task details, ~15-20s) ──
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
                from app.core.config import settings as _settings
                enricher_model = _settings.LLM_FAST_MODEL or None
                enricher_client = (
                    LLMClient(model=enricher_model, timeout=180.0)
                    if enricher_model
                    else LLMClient(timeout=180.0)
                )
                enricher_agent = EnricherAgent(client=enricher_client)
                enricher_agent.BATCH_SIZE = ENRICHER_BATCH_SIZE_STREAMING
                enrich_semaphore = asyncio.Semaphore(ENRICHER_MAX_CONCURRENT)

                # Build enricher system prompt (replicates EnricherAgent.run)
                from app.ai.schemas import EnricherOutput
                from app.ai.prompts import ENRICHER_SYSTEM
                from app.ai.domains import get_intent_adapter

                shape_guidance = (
                    f"OUTPUT SHAPE: {shape_spec.name}\n"
                    f"- Phases represent: {shape_spec.phase_semantics}\n"
                    f"- Task details should emphasize: {shape_spec.task_detail_focus}"
                )

                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else ""
                skeletons_list = [s.model_dump() for s in skeleton.tasks]
                skeleton_list_str = "\n".join(
                    f"{s['order']}. [{s['phase_slug']}] {s['title']}" for s in skeletons_list
                )
                # Build custom properties prompt block for enricher
                from app.ai.engine import _build_custom_properties_block
                _custom_props_block = _build_custom_properties_block(proposed_custom_properties) if proposed_custom_properties else ""

                enricher_system = ENRICHER_SYSTEM.format(
                    prompt=prompt,
                    intent=classification.intent,
                    task_count=classification.task_target,
                    time_horizon_days=classification.time_horizon_days,
                    is_work=classification.is_work,
                    skeleton_list=skeleton_list_str,
                    intent_knowledge=intent_block,
                    shape_guidance=shape_guidance,
                    memory_context=memory_context,
                    custom_properties_block=_custom_props_block,
                )
                all_titles = [s["title"] for s in skeletons_list]

                # Create batches for parallel enrichment.
                batches = []
                for i in range(0, len(skeletons_list), enricher_agent.BATCH_SIZE):
                    batches.append(skeletons_list[i:i + enricher_agent.BATCH_SIZE])

                logger.info(f"[BG]   Processing {len(skeletons_list)} tasks in {len(batches)} parallel batches (batch_size={enricher_agent.BATCH_SIZE})")

                # Each batch enriches + emits task_enriched when done
                _enrich_trackers: list[UsageTracker] = []

                async def _enrich_and_emit(idx: int, batch: list[dict]) -> list[EnrichedTask]:
                    async with enrich_semaphore:
                        batch_titles = [s["title"] for s in batch]
                        logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: starting enrichment for {len(batch)} tasks")
                        enriched_ok = False
                        _enrich_t0 = time.monotonic()
                        try:
                            with track_usage() as _t_enrich:
                                batch_tasks = await enricher_agent._enrich_single_batch(
                                    enricher_system, prompt, batch, all_titles, idx
                                )
                            _enrich_trackers.append(_t_enrich)
                            logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: enriched {len(batch_tasks)} tasks in {time.monotonic() - _enrich_t0:.1f}s")
                            enriched_ok = True
                            return batch_tasks
                        except Exception as e:
                            logger.warning(
                                f"[BG]   Batch {idx + 1}/{len(batches)} failed: {type(e).__name__}: {e} "
                                f"(tasks: {batch_titles})",
                                exc_info=True,
                            )
                            return []
                        finally:
                            # Always emit — tasks should glow whether enrichment succeeded or not
                            if not enriched_ok:
                                logger.info(f"[BG]   Batch {idx + 1}/{len(batches)}: emitting task_enriched despite failure (fallback will fill gaps)")
                            task.emit({
                                "type": "task_enriched",
                                "data": {"titles": batch_titles},
                            })

                results = await asyncio.gather(
                    *[_enrich_and_emit(idx, batch) for idx, batch in enumerate(batches)]
                )
                all_enriched: list[EnrichedTask] = []
                for batch_tasks in results:
                    all_enriched.extend(batch_tasks)

                # Merge enrichment usage trackers
                _combined_enrich = UsageTracker()
                _total_enrich_ms = 0
                for _et in _enrich_trackers:
                    _combined_enrich.records.extend(_et.records)
                    if _et.latency_ms is not None:
                        _total_enrich_ms += _et.latency_ms
                _combined_enrich._end_time = _combined_enrich._start_time + (_total_enrich_ms / 1000.0)
                _usage_entries.append(("plot_generation:enrich", _combined_enrich))

                enricher_result = EnricherOutput(tasks=all_enriched)
                logger.info(
                    f"[BG]   Enricher returned {len(enricher_result.tasks)}/{len(skeleton.tasks)} tasks"
                )
                logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")
            finally:
                heartbeat_stop.set()
                heartbeat_task.cancel()
                try:
                    await heartbeat_task
                except asyncio.CancelledError:
                    pass

            # Use enriched tasks for the rest of the pipeline.
            # If enrichment failed (partially or fully), fill gaps from skeletons
            # so the plot still saves with at least titles and phases.
            enriched_tasks = enricher_result.tasks

            # After enrichment, coerce phase_slugs back to skeleton ground truth
            title_to_skeleton_slug = {
                s.title.lower().strip(): s.phase_slug for s in skeleton.tasks
            }
            order_to_skeleton_slug = {
                s.order: s.phase_slug for s in skeleton.tasks
            }
            valid_slugs = set(slug_to_phase_id.keys())

            for et in enriched_tasks:
                if et.phase_slug not in valid_slugs:
                    # Try title match first, then fall back to order match
                    correct_slug = title_to_skeleton_slug.get(et.title.lower().strip())
                    if not correct_slug:
                        correct_slug = order_to_skeleton_slug.get(et.order)
                    if correct_slug:
                        logger.warning(f"[BG] Coerced phase_slug '{et.phase_slug}' → '{correct_slug}' for task '{et.title}'")
                        et.phase_slug = correct_slug
                    else:
                        # Task title was also changed by enricher — assign to first phase
                        logger.warning(f"[BG] Unknown slug '{et.phase_slug}' for task '{et.title}', assigning to first phase")
                        et.phase_slug = proposed_phases[0].slug

            if len(enriched_tasks) < len(skeleton.tasks):
                from app.ai.config import FALLBACK_ESTIMATE_HOURS
                fallback_hours = FALLBACK_ESTIMATE_HOURS.get(classification.complexity, 4.0)
                fallback_count = len(skeleton.tasks) - len(enriched_tasks)
                logger.warning(f"[BG]   {fallback_count} tasks missing enrichment — filling from skeletons (estimate={fallback_hours}h)")
                enriched_titles = {t.title.lower().strip() for t in enriched_tasks}
                enriched_orders = {t.order for t in enriched_tasks}
                for skel in skeleton.tasks:
                    if skel.title.lower().strip() not in enriched_titles and skel.order not in enriched_orders:
                        logger.warning(f"[BG] Enrichment missing task '{skel.title}' (order={skel.order}), using skeleton fallback")
                        enriched_tasks.append(EnrichedTask(
                            title=skel.title,
                            description=f"Complete the task: {skel.title}.",
                            phase_slug=skel.phase_slug,
                            order=skel.order,
                            status="todo",
                            priority="medium",
                            estimate_hours=fallback_hours,
                            blocked_by_titles=[],
                            checklist=[],
                            acceptance_criteria=[],
                            role=None,
                            artifact_hints=[],
                        ))

            # Final validation: ensure every phase has at least 1 enriched task
            enriched_phase_slugs = {et.phase_slug for et in enriched_tasks}
            for phase in proposed_phases:
                if phase.slug not in enriched_phase_slugs:
                    from app.ai.config import FALLBACK_ESTIMATE_HOURS
                    _fb_hours = FALLBACK_ESTIMATE_HOURS.get(classification.complexity, 4.0)
                    logger.warning(f"[BG]   Phase '{phase.name}' has no enriched tasks — creating minimal fallback")
                    enriched_tasks.append(EnrichedTask(
                        title=f"Plan {phase.name} activities",
                        description=f"Plan and execute activities for the {phase.name} phase.",
                        phase_slug=phase.slug,
                        order=len(enriched_tasks) + 1,
                        status="todo",
                        priority="medium",
                        estimate_hours=_fb_hours,
                        blocked_by_titles=[],
                        checklist=[],
                        acceptance_criteria=[],
                        role=None,
                        artifact_hints=[],
                    ))

            # ── Step 3: Schedule ──
            logger.info("[BG] ══ Step 3: Schedule ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Scheduling timeline..."})

            title_to_id: dict[str, str] = {}
            task_data_list: list[dict] = []
            for et in enriched_tasks:
                task_id = str(uuid.uuid4())
                title_to_id[et.title.lower().strip()] = task_id
                task_data_list.append({
                    "id": task_id,
                    "title": et.title,
                    "description": et.description,
                    "phase": et.phase_slug,
                    "order": et.order,
                    "status": et.status,
                    "priority": et.priority,
                    "estimate_hours": et.estimate_hours,
                    "blocked_by_titles": et.blocked_by_titles,
                    "checklist": [i.model_dump() for i in et.checklist],
                    "acceptance_criteria": et.acceptance_criteria,
                    "role": et.role,
                    "artifact_hints": [h.model_dump() for h in et.artifact_hints],
                    "custom_property_values": [v.model_dump() for v in et.custom_property_values] if et.custom_property_values else [],
                })

            dependencies: list[tuple[str, str]] = []
            for td in task_data_list:
                for dep_title in td["blocked_by_titles"]:
                    dep_id = title_to_id.get(dep_title.lower().strip())
                    if dep_id and dep_id != td["id"]:
                        dependencies.append((td["id"], dep_id))

            estimates = {td["id"]: td["estimate_hours"] for td in task_data_list}
            scheduler_agent = SchedulerAgent()
            sched_result = await scheduler_agent.run(
                task_ids=[td["id"] for td in task_data_list],
                estimates=estimates,
                dependencies=dependencies,
                plot_start=date.today(),
                is_work=classification.is_work,
                scheduler_mode=shape_spec.scheduler_mode,
            )

            logger.info(
                f"[BG]   Scheduled {len(task_data_list)} tasks, "
                f"{sched_result.get('duration_days', '?')} days, "
                f"critical path={len(sched_result.get('critical_path', []))} tasks"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            for td in task_data_list:
                sched = sched_result["schedule"].get(td["id"], {})
                td["due_date"] = sched.get("due_date")

            # ── Step 4: Validate ──
            logger.info("[BG] ══ Step 4: Validate ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Validating plot quality..."})
            validator_agent = ValidatorAgent()
            validation = await validator_agent.run(
                tasks=task_data_list,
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
            task.emit({"type": "status", "message": "Saving plot..."})
            plot = await engine._write_plot_to_db(
                db=db,
                user_id=user_id,
                prompt=prompt,
                classification=classification,
                phases=skeleton.phases,
                task_data_list=task_data_list,
                dependencies=dependencies,
                sched_result=sched_result,
                validation=validation,
                existing_plot_id=plot_id_uuid,
                phase_id_map=phase_id_map,
                custom_properties=proposed_custom_properties or None,
            )

            logger.info(f"[BG]   Plot saved: {plot.id}")
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # ── Record all accumulated LLM usage ──
            for req_type, _tracker in _usage_entries:
                try:
                    await record_llm_usage(
                        db, tracker=_tracker,
                        model=_llm.model,
                        provider=_llm.provider,
                        request_type=req_type,
                        user_id=user_id,
                        plot_id=plot_id_uuid,
                    )
                except Exception as e:
                    logger.warning(f"[BG] Failed to record usage for {req_type}: {e}")
            await db.commit()

            # ── Select kit artifacts before emitting complete ──
            kit_hints = _select_kit_artifacts(task_data_list)

            # ── Complete ──
            logger.info("[BG] ══ Complete ══")
            logger.info(f"[BG]   Total pipeline: {time.monotonic() - pipeline_start:.1f}s")
            total_hours = sum(td.get("estimate_hours", 0) for td in task_data_list)
            phase_names = [p.name for p in skeleton.phases]

            task.emit({
                "type": "complete",
                "data": {
                    "plot_id": str(plot.id),
                    "title": plot.name,
                    "description": plot.description,
                    "total_tasks": len(task_data_list),
                    "total_hours": round(total_hours, 1),
                    "duration_days": sched_result.get("duration_days", 0),
                    "start_date": sched_result["start_date"].isoformat() if sched_result.get("start_date") else None,
                    "end_date": sched_result["end_date"].isoformat() if sched_result.get("end_date") else None,
                    "score": validation.score,
                    "groups": phase_names,
                    "warnings": validation.warnings,
                    "risks": validation.risks,
                    "kit_total": len(kit_hints),
                },
            })

            # ── Phase 6: Execution Kit — generate artifacts in background ──
            if kit_hints:
                logger.info(f"[BG] ══ Execution Kit: {len(kit_hints)} artifacts ══")
                task.emit({"type": "kit_started", "data": {"total": len(kit_hints)}})

                # Create engine instance for artifact generation
                from app.ai.engine import DecompositionEngine
                kit_engine = DecompositionEngine()

                # Build title→task_data mapping for context
                title_to_task_data = {td["title"]: td for td in task_data_list}

                # Load real task IDs from DB (task_data_list IDs were pre-assigned UUIDs used in DB write)
                from sqlalchemy import select as sa_select
                db_tasks_result = await db.execute(
                    sa_select(TaskModel).where(TaskModel.plot_id == plot.id)
                )
                db_tasks = db_tasks_result.scalars().all()
                title_to_db_task = {t.title: t for t in db_tasks}
                all_task_titles = [t.title for t in db_tasks]

                kit_semaphore = asyncio.Semaphore(5)
                kit_generated = 0
                kit_failed = 0

                async def _generate_kit_artifact(idx: int, hint: dict):
                    nonlocal kit_generated, kit_failed
                    artifact_title = hint["title"]
                    artifact_type = hint["type"]
                    task_title = hint["task_title"]

                    try:
                        async with kit_semaphore:
                            db_task = title_to_db_task.get(task_title)
                            if not db_task:
                                logger.warning(f"[BG] Kit artifact: task '{task_title}' not found in DB, skipping")
                                kit_failed += 1
                                task.emit({
                                    "type": "kit_artifact_failed",
                                    "data": {"artifact_title": artifact_title, "current": idx + 1, "total": len(kit_hints)},
                                })
                                return

                            td = title_to_task_data.get(task_title, {})
                            neighbor_titles = [t for t in all_task_titles if t != task_title][:5]

                            # Use a fresh DB session per artifact
                            async with async_session_maker() as art_db:
                                artifact = await kit_engine.generate_artifact_with_context(
                                    db=art_db,
                                    task_id=db_task.id,
                                    user_id=user_id,
                                    artifact_type=artifact_type,
                                    artifact_title=artifact_title,
                                    plot_title=plot.name or "",
                                    plot_description=plot.description or "",
                                    task_title=task_title,
                                    task_description=td.get("description", ""),
                                    acceptance_criteria=td.get("acceptance_criteria", []),
                                    neighbor_titles=neighbor_titles,
                                    plot_id=plot.id,
                                )

                            kit_generated += 1

                            # Build type config for the event
                            type_config = {
                                "spreadsheet": {"label": "Spreadsheet", "color": "#10B981"},
                                "document": {"label": "Document", "color": "#3B82F6"},
                                "checklist": {"label": "Checklist", "color": "#F59E0B"},
                                "email": {"label": "Email", "color": "#8B5CF6"},
                                "visual": {"label": "Visual", "color": "#EC4899"},
                                "code": {"label": "Code", "color": "#6366F1"},
                            }
                            config = type_config.get(artifact_type, {"label": "Custom", "color": "#6B7280"})

                            task.emit({
                                "type": "kit_artifact_complete",
                                "data": {
                                    "task_id": str(db_task.id),
                                    "task_title": task_title,
                                    "artifact_id": str(artifact.id),
                                    "artifact_title": artifact_title,
                                    "artifact_type": artifact_type,
                                    "type_label": config["label"],
                                    "type_color": config["color"],
                                    "preview_content": artifact.preview_content,
                                    "current": idx + 1,
                                    "total": len(kit_hints),
                                },
                            })
                            logger.info(f"[BG]   Kit artifact {idx + 1}/{len(kit_hints)}: '{artifact_title}' OK")

                    except Exception as e:
                        kit_failed += 1
                        logger.warning(f"[BG]   Kit artifact {idx + 1}/{len(kit_hints)}: '{artifact_title}' FAILED: {e}")
                        task.emit({
                            "type": "kit_artifact_failed",
                            "data": {"artifact_title": artifact_title, "current": idx + 1, "total": len(kit_hints)},
                        })

                await asyncio.gather(
                    *[_generate_kit_artifact(idx, hint) for idx, hint in enumerate(kit_hints)],
                    return_exceptions=True,
                )

                task.emit({
                    "type": "kit_complete",
                    "data": {"total_generated": kit_generated, "total_failed": kit_failed},
                })
                logger.info(f"[BG]   Kit complete: {kit_generated} generated, {kit_failed} failed")

        except Exception as e:
            logger.error(f"[BG] Generation failed for plot {task.plot_id}: {e}", exc_info=True)
            # Mark plot as failed in the DB
            try:
                plot = await db.get(Plot, task.plot_id)
                if plot and plot.status == "generating":
                    plot.status = "failed"
                    await db.commit()
            except Exception:
                logger.error(f"[BG] Failed to mark plot {task.plot_id} as failed", exc_info=True)
            task.emit({"type": "error", "message": str(e)})
            task.error = str(e)
        finally:
            task.done = True
            task._done_at = time.monotonic()
            task._new_event.set()  # Wake up stream_events so it sees done=True


def _select_kit_artifacts(task_data_list: list[dict], max_artifacts: int = 10) -> list[dict]:
    """Select top artifacts for the execution kit, maximizing type and phase diversity."""
    candidates = []
    for td in task_data_list:
        for hint in td.get("artifact_hints", []):
            candidates.append({
                "task_title": td["title"],
                "task_id": td["id"],
                "type": hint.get("type", "document"),
                "title": hint.get("title", f"{td['title']} artifact"),
                "phase": td.get("phase", ""),
                "priority": td.get("priority", "medium"),
            })

    if not candidates:
        return []

    # Score: priority weight + type diversity + phase diversity
    priority_weights = {"critical": 5, "high": 4, "medium": 3, "low": 2}
    types_seen: set[str] = set()
    phases_seen: set[str] = set()
    scored = []

    for c in candidates:
        score = priority_weights.get(c["priority"], 3)
        if c["type"] not in types_seen:
            score += 2  # type diversity bonus
        if c["phase"] not in phases_seen:
            score += 1  # phase diversity bonus
        scored.append((score, c))
        types_seen.add(c["type"])
        phases_seen.add(c["phase"])

    # Sort by score descending, take top N
    scored.sort(key=lambda x: x[0], reverse=True)
    selected = []
    for _, c in scored[:max_artifacts]:
        c["order"] = len(selected) + 1
        selected.append(c)

    return selected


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
