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
    COMPLEXITY_TARGETS, compute_time_horizon, get_group_target, OPTION_COLORS_STR,
    ENRICHER_BATCH_SIZE_STREAMING, ENRICHER_MAX_CONCURRENT, SKELETON_MAX_CONCURRENT,
    MAX_TOKENS_ROUTER, MAX_TOKENS_ORG_PROPOSAL,
    MAX_TOKENS_SKELETON_GROUP,
    TEMP_CLASSIFICATION, TEMP_STRUCTURE,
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
    "research": "🔍",
    "travel": "✈️",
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
    _org_confirmed: asyncio.Event = field(default_factory=asyncio.Event, repr=False)
    _org_correction: str | None = field(default=None, repr=False)
    _new_event: asyncio.Event = field(default_factory=asyncio.Event, repr=False)

    def emit(self, event: dict):
        self.events.append(event)
        self._new_event.set()


def get_task(plot_id: str) -> GenerationTask | None:
    return _tasks.get(plot_id)


def confirm_organization(plot_id: str, correction: str | None = None) -> bool:
    """Signal confirmation (or correction) of proposed organization for a running task.

    Returns True if a waiting task was found and signalled, False otherwise.
    """
    task = _tasks.get(plot_id)
    if not task or task.done:
        return False
    task._org_correction = correction
    task._org_confirmed.set()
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
    output_shape: str | None = None,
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
            output_shape=output_shape,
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
    output_shape: str | None = None,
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
    from app.ai.client import LLMClient, fast_llm
    from app.ai.schemas import EnrichedTask, ArchitectOutput

    # Shared LLM client so we can read .model / .provider for usage records
    _llm = LLMClient()
    # Fast model for classification + organization proposal (speed-critical first impression)
    _fast = fast_llm

    async with async_session_maker() as db:
        try:
            plot_id_uuid = task.plot_id
            # Collect usage data from all LLM calls for bulk recording at the end
            _usage_entries: list[tuple[str, UsageTracker]] = []  # (request_type, tracker)

            # Fetch user preference memories for injection into prompts
            from app.services.agent_memory import get_memory_context
            _mem_t0 = time.monotonic()
            memory_context = await get_memory_context(db, user_id)
            logger.info(f"[BG]   Memory context fetch: {time.monotonic() - _mem_t0:.1f}s")

            pipeline_start = time.monotonic()

            # ── Step 1+2a: Classify + Propose Organization (ONE LLM call) ──
            logger.info("[BG] ══ Step 1+2a: Classification + Organization Proposal ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Understanding your plot..."})

            generation_start = time.monotonic()

            from app.ai.domains import get_intent_adapter
            from app.ai.shapes import get_shape_spec

            if complexity and intent:
                # Pre-selected: instant classification + fast organization proposal (Haiku)
                from app.ai.shapes import infer_output_shape, infer_generation_depth, validate_classification_depth, _SHAPE_DEPTH_FORCE

                default_tasks, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
                final_task_target = task_target or default_tasks

                if output_shape:
                    inferred_shape = output_shape
                    if output_shape in _SHAPE_DEPTH_FORCE:
                        inferred_depth = _SHAPE_DEPTH_FORCE[output_shape]
                    else:
                        inferred_depth = infer_generation_depth(intent, prompt)
                else:
                    inferred_shape = infer_output_shape(intent, prompt, complexity)
                    inferred_depth = infer_generation_depth(intent, prompt)

                # Guardrail: fix contradictory shape × intent × depth combos
                inferred_shape, inferred_depth = validate_classification_depth(
                    intent, inferred_shape, inferred_depth,
                )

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
                    generation_depth=inferred_depth,
                )

                shape_spec = get_shape_spec(classification.output_shape)
                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else "No domain-specific knowledge available."
                assumptions_block = ""

                _group_target = get_group_target(classification.output_shape, classification.group_target)

                from app.ai.schemas import OrganizationProposalOutput
                from app.ai.prompts import ORGANIZATION_PROPOSER_SYSTEM, get_custom_property_rules

                with track_usage() as _t_classify:
                    org_proposal = await _fast.generate_structured(
                        system=ORGANIZATION_PROPOSER_SYSTEM.format(
                            prompt=prompt,
                            intent=classification.intent,
                            complexity=classification.complexity,
                            group_target=_group_target,
                            time_horizon_days=classification.time_horizon_days,
                            intent_knowledge=intent_block,
                            assumptions_block=assumptions_block,
                            shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Groups represent: {shape_spec.phase_semantics}\n- Task details should emphasize: {shape_spec.task_detail_focus}",
                            option_colors=OPTION_COLORS_STR,
                            custom_property_rules=get_custom_property_rules(classification.generation_depth),
                        ),
                        user=f"Propose organization for: {prompt}",
                        output_model=OrganizationProposalOutput,
                        max_tokens=MAX_TOKENS_ORG_PROPOSAL,
                        temperature=TEMP_STRUCTURE,
                    )
                _usage_entries.append(("plot_generation:classify", _t_classify))
                proposed_organization = org_proposal.organization
                proposed_options = proposed_organization.primary.options
                proposed_custom_properties = getattr(org_proposal, "custom_properties", []) or []

                logger.info(f"[BG] Using pre-selected: intent={intent}, complexity={complexity}, tasks={final_task_target}")
            else:
                # Normal flow: TWO PARALLEL calls (classification + organization proposal)
                # Splitting into parallel calls halves wall-clock time vs one combined call.
                from app.ai.schemas import OrganizationProposalOutput
                from app.ai.prompts import ROUTER_SYSTEM, ORGANIZATION_PROPOSER_SYSTEM, get_custom_property_rules

                classify_user_msg = f"Classify this plot:\n\n{prompt}"
                if team_size:
                    classify_user_msg += f"\n\nTeam size: {team_size}"
                if target_date:
                    classify_user_msg += f"\n\nTarget completion date: {target_date}"

                # Fire both LLM calls in parallel
                async def _classify():
                    with track_usage() as _t:
                        result = await _fast.generate_structured(
                            system=ROUTER_SYSTEM,
                            user=classify_user_msg,
                            output_model=Classification,
                            max_tokens=MAX_TOKENS_ROUTER,
                            temperature=TEMP_CLASSIFICATION,
                        )
                    _usage_entries.append(("plot_generation:classify", _t))
                    return result

                async def _propose_org(cls_future):
                    # Wait for classification so we can inject intent/shape context
                    cls = await cls_future

                    # User-selected shape overrides LLM inference
                    if output_shape:
                        from app.ai.shapes import _SHAPE_DEPTH_FORCE
                        cls.output_shape = output_shape
                        # Only force depth for truly incompatible shapes (document)
                        if output_shape in _SHAPE_DEPTH_FORCE:
                            cls.generation_depth = _SHAPE_DEPTH_FORCE[output_shape]
                        # Otherwise trust the LLM's classification

                    # Guardrail: fix contradictory shape × intent × depth combos
                    from app.ai.shapes import validate_classification_depth
                    cls.output_shape, cls.generation_depth = validate_classification_depth(
                        cls.intent, cls.output_shape, cls.generation_depth,
                    )

                    _shape_spec = get_shape_spec(cls.output_shape)
                    _adapter = get_intent_adapter(cls.intent)
                    _intent_block = _adapter.to_prompt_block() if _adapter else "No domain-specific knowledge available."
                    _assumptions_block = ""
                    if cls.assumptions:
                        _assumptions_block = "ASSUMPTIONS BEING MADE:\n" + "\n".join(
                            f"- {a}" for a in cls.assumptions
                        )
                    _group_target = get_group_target(cls.output_shape, cls.group_target)
                    with track_usage() as _t:
                        result = await _fast.generate_structured(
                            system=ORGANIZATION_PROPOSER_SYSTEM.format(
                                prompt=prompt,
                                intent=cls.intent,
                                complexity=cls.complexity,
                                group_target=_group_target,
                                time_horizon_days=cls.time_horizon_days,
                                intent_knowledge=_intent_block,
                                assumptions_block=_assumptions_block,
                                shape_guidance=f"OUTPUT SHAPE: {_shape_spec.name}\n- Groups represent: {_shape_spec.phase_semantics}\n- Task details should emphasize: {_shape_spec.task_detail_focus}",
                                option_colors=OPTION_COLORS_STR,
                                custom_property_rules=get_custom_property_rules(cls.generation_depth),
                            ),
                            user=f"Propose organization for: {prompt}",
                            output_model=OrganizationProposalOutput,
                            max_tokens=MAX_TOKENS_ORG_PROPOSAL,
                            temperature=TEMP_STRUCTURE,
                        )
                    _usage_entries.append(("plot_generation:org_propose", _t))
                    return result, _shape_spec, _adapter, _intent_block, _assumptions_block

                # Classification runs first, org proposal starts right after (sequential but smaller)
                classify_task = asyncio.create_task(_classify())
                org_result, shape_spec, adapter, intent_block, assumptions_block = await _propose_org(classify_task)
                classification = await classify_task  # Already done by this point

                proposed_organization = org_result.organization
                proposed_options = proposed_organization.primary.options
                proposed_custom_properties = getattr(org_result, "custom_properties", []) or []

            # For potential re-proposals during confirmation
            group_target = get_group_target(classification.output_shape, classification.group_target)
            # Keep a reference to the primary grouping property def
            proposed_grouping = proposed_organization.primary

            logger.info(
                f"[BG]   intent={classification.intent}, complexity={classification.complexity}, "
                f"tasks={classification.task_target}, groups={classification.group_target}, "
                f"shape={classification.output_shape}, options={len(proposed_options)}"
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

            # ── Organization Confirmation Pause ──
            logger.info("[BG] ══ Organization Confirmation ══")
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
                        "type": "organization_proposed",
                        "data": {
                            "primary": {
                                "property_name": proposed_grouping.property_name,
                                "property_slug": proposed_grouping.property_slug,
                                "description": proposed_grouping.description,
                                "options": [
                                    {
                                        "label": o.label,
                                        "color": o.color,
                                        "description": o.description,
                                    }
                                    for o in proposed_options
                                ],
                            },
                            "alternatives": [
                                {
                                    "property_name": alt.property_name,
                                    "property_slug": alt.property_slug,
                                    "description": alt.description,
                                    "options": [
                                        {"label": o.label, "color": o.color, "description": o.description}
                                        for o in alt.options
                                    ],
                                }
                                for alt in proposed_organization.alternatives
                            ],
                            "classification": {
                                "title": classification.title,
                                "summary": classification.summary,
                                "assumptions": classification.assumptions,
                                "output_shape": classification.output_shape,
                            },
                        },
                    })

                    task._org_confirmed.clear()
                    task._org_correction = None

                    try:
                        await asyncio.wait_for(task._org_confirmed.wait(), timeout=600)
                    except asyncio.TimeoutError:
                        raise Exception("Organization confirmation timed out after 10 minutes")

                    if task._org_correction:
                        logger.info(f"[BG]   Organization correction: {task._org_correction!r}")
                        task.emit({"type": "status", "message": "Adjusting organization..."})
                        from app.ai.prompts import ORGANIZATION_PROPOSER_SYSTEM, get_custom_property_rules
                        from app.ai.schemas import OrganizationProposalOutput
                        with track_usage() as _t_correct:
                            org_proposal = await _fast.generate_structured(
                                system=ORGANIZATION_PROPOSER_SYSTEM.format(
                                    prompt=f"{prompt}\n\nORGANIZATION CORRECTION FROM USER: {task._org_correction}",
                                    intent=classification.intent,
                                    complexity=classification.complexity,
                                    group_target=group_target,
                                    time_horizon_days=classification.time_horizon_days,
                                    intent_knowledge=intent_block,
                                    assumptions_block=assumptions_block,
                                    shape_guidance=f"OUTPUT SHAPE: {shape_spec.name}\n- Groups represent: {shape_spec.phase_semantics}\n- Task details should emphasize: {shape_spec.task_detail_focus}",
                                    option_colors=OPTION_COLORS_STR,
                                    custom_property_rules=get_custom_property_rules(classification.generation_depth),
                                ),
                                user=f"Propose organization for: {prompt}\n\nUser correction: {task._org_correction}",
                                output_model=OrganizationProposalOutput,
                                max_tokens=MAX_TOKENS_ORG_PROPOSAL,
                                temperature=TEMP_STRUCTURE,
                            )
                        _usage_entries.append(("plot_generation:org_correct", _t_correct))
                        proposed_organization = org_proposal.organization
                        proposed_grouping = proposed_organization.primary
                        proposed_options = proposed_grouping.options
                        proposed_custom_properties = getattr(org_proposal, "custom_properties", []) or []
                        logger.info(f"[BG]   Re-proposed {len(proposed_options)} options")
                        continue
                    else:
                        logger.info("[BG]   Organization confirmed")
                        break
            finally:
                confirm_heartbeat_stop.set()
                confirm_heartbeat_task.cancel()
                try:
                    await confirm_heartbeat_task
                except asyncio.CancelledError:
                    pass

            # Build option ID map from confirmed options
            def _opt_slug(label: str) -> str:
                return label.lower().replace(" ", "-").replace("&", "and")

            option_id_map: dict[str, str] = {}  # slug → pre-assigned UUID
            for opt in proposed_options:
                option_id_map[_opt_slug(opt.label)] = str(_uuid.uuid4())

            task.emit({
                "type": "organization_confirmed",
                "data": {
                    "property_name": proposed_grouping.property_name,
                    "property_id": None,  # Will be set after DB write
                    "options": [
                        {
                            "id": option_id_map[_opt_slug(o.label)],
                            "label": o.label,
                            "color": o.color,
                        }
                        for o in proposed_options
                    ],
                },
            })

            # Emit grouping options — columns appear on the board
            for opt in proposed_options:
                opt_slug = _opt_slug(opt.label)
                task.emit({
                    "type": "grouping_option",
                    "data": {
                        "id": option_id_map[opt_slug],
                        "label": opt.label,
                        "slug": opt_slug,
                        "color": opt.color,
                        "description": opt.description,
                    },
                })

            # ── Step 2b: Task Skeletons ──
            logger.info("[BG] ══ Step 2b: Task Skeletons ══")
            step_start = time.monotonic()
            task.emit({"type": "status", "message": "Generating tasks..."})

            from app.ai.schemas import TaskSkeletonOutput, TaskSkeleton
            from app.ai.prompts import TASK_SKELETON_GROUP_SYSTEM, CONTENT_SKELETON_SYSTEM, get_task_title_rules

            num_options = len(proposed_options)
            # Ensure task_target is sufficient for the number of groups
            effective_task_target = max(classification.task_target, num_options * 3)

            shape_guidance = (
                f"OUTPUT SHAPE: {shape_spec.name}\n"
                f"- Groups represent: {shape_spec.phase_semantics}\n"
                f"- Task details should emphasize: {shape_spec.task_detail_focus}"
            )

            _skeleton_trackers: list[UsageTracker] = []

            if classification.content_mode:
                # ── Content mode: single call generates ALL skeletons at once ──
                # Uses pre-defined groups so slugs match exactly. Ensures variety
                # across groups (no duplicate meals across days, etc.)
                valid_slugs = {_opt_slug(o.label) for o in proposed_options}
                per_group_target = max(3, effective_task_target // num_options)

                groups_block = "\n".join(
                    f"- {o.label} (slug: {_opt_slug(o.label)}) — {o.description}"
                    for o in proposed_options
                )

                _skel_t0 = time.monotonic()
                with track_usage() as _t_skel:
                    content_result = await _fast.generate_structured(
                        system=CONTENT_SKELETON_SYSTEM.format(
                            prompt=prompt,
                            intent=classification.intent,
                            complexity=classification.complexity,
                            time_horizon_days=classification.time_horizon_days,
                            intent_knowledge=intent_block,
                            shape_guidance=shape_guidance,
                            groups_block=groups_block,
                            task_target=effective_task_target,
                            num_groups=num_options,
                            per_group_target=per_group_target,
                            task_title_rules=get_task_title_rules(True),
                        ),
                        user=f"Generate {effective_task_target} unique tasks across {num_options} groups for: {prompt}",
                        output_model=TaskSkeletonOutput,
                        max_tokens=max(4096, effective_task_target * 150),
                        temperature=TEMP_STRUCTURE,
                    )
                _skeleton_trackers.append(_t_skel)
                logger.info(f"[BG]   Content-mode single-call skeleton: {len(content_result.tasks)} tasks in {time.monotonic() - _skel_t0:.1f}s")

                # Validate grouping_value slugs — fuzzy-match any that don't match exactly
                all_skeleton_tasks = []
                for t in content_result.tasks:
                    gv = t.grouping_value
                    if gv not in valid_slugs:
                        from rapidfuzz import process as _rfp
                        match = _rfp.extractOne(gv, list(valid_slugs), score_cutoff=60)
                        gv = match[0] if match else list(valid_slugs)[0]
                    all_skeleton_tasks.append(TaskSkeleton(
                        title=t.title,
                        grouping_value=gv,
                        order=t.order,
                    ))

                # Re-number order globally
                for i, t in enumerate(all_skeleton_tasks):
                    t.order = i + 1

            else:
                # ── Action mode: parallel per-option skeleton generation ──
                base_per_option = max(3, effective_task_target // num_options)
                remainder = max(0, effective_task_target - (base_per_option * num_options))

                all_groups_block = "\n".join(
                    f"- {o.label} (slug: {_opt_slug(o.label)}) — {o.description}"
                    for o in proposed_options
                )

                skeleton_parallelism = max(1, min(num_options, SKELETON_MAX_CONCURRENT))
                skeleton_semaphore = asyncio.Semaphore(skeleton_parallelism)

                async def _generate_option_tasks(idx: int, opt) -> list:
                    """Generate task skeletons for a single grouping option."""
                    opt_target = base_per_option + (1 if idx < remainder else 0)
                    opt_s = _opt_slug(opt.label)

                    async with skeleton_semaphore:
                        _skel_t0 = time.monotonic()
                        with track_usage() as _t_skel:
                            result = await _fast.generate_structured(
                                system=TASK_SKELETON_GROUP_SYSTEM.format(
                                    prompt=prompt,
                                    intent=classification.intent,
                                    complexity=classification.complexity,
                                    time_horizon_days=classification.time_horizon_days,
                                    intent_knowledge=intent_block,
                                    shape_guidance=shape_guidance,
                                    all_groups_block=all_groups_block,
                                    target_group_name=opt.label,
                                    target_group_value=opt_s,
                                    target_group_description=opt.description,
                                    group_task_target=opt_target,
                                    task_title_rules=get_task_title_rules(False),
                                    group_index=idx + 1,
                                    total_groups=num_options,
                                    variety_hint="",
                                ),
                                user=f"Generate {opt_target} task titles for group \"{opt.label}\" in the project: {prompt}",
                                output_model=TaskSkeletonOutput,
                                max_tokens=MAX_TOKENS_SKELETON_GROUP,
                                temperature=TEMP_STRUCTURE,
                            )
                        _skeleton_trackers.append(_t_skel)
                        logger.info(f"[BG]   Option '{opt.label}' skeleton LLM call: {time.monotonic() - _skel_t0:.1f}s")
                        tasks = []
                        for t in result.tasks:
                            tasks.append(TaskSkeleton(
                                title=t.title,
                                grouping_value=opt_s,
                                order=t.order,
                            ))
                        logger.info(f"[BG]   Option '{opt.label}': {len(tasks)} tasks")
                        return tasks

                option_results = await asyncio.gather(
                    *[_generate_option_tasks(idx, opt) for idx, opt in enumerate(proposed_options)],
                    return_exceptions=True,
                )

                # Merge results, assign global ordering
                all_skeleton_tasks = []
                for idx, result in enumerate(option_results):
                    if isinstance(result, Exception):
                        logger.error(f"[BG]   Option {idx} skeleton failed: {result}")
                    else:
                        all_skeleton_tasks.extend(result)

                # Re-number order globally
                for i, t in enumerate(all_skeleton_tasks):
                    t.order = i + 1

                # Deduplicate titles globally (keep first occurrence)
                seen_titles: set[str] = set()
                unique_tasks = []
                for t in all_skeleton_tasks:
                    key = t.title.lower().strip()
                    if key not in seen_titles:
                        seen_titles.add(key)
                        unique_tasks.append(t)
                all_skeleton_tasks = unique_tasks

                # Check for empty options and retry
                options_with_tasks = {t.grouping_value for t in all_skeleton_tasks}
                empty_options = [o for o in proposed_options if _opt_slug(o.label) not in options_with_tasks]

                if empty_options:
                    logger.warning(f"[BG]   {len(empty_options)} empty options, retrying: {[o.label for o in empty_options]}")
                    retry_jobs = [
                        _generate_option_tasks(
                            next(i for i, o in enumerate(proposed_options) if o.label == eo.label),
                            eo,
                        )
                        for eo in empty_options
                    ]
                    retry_results = await asyncio.gather(*retry_jobs, return_exceptions=True)
                    for idx, result in enumerate(retry_results):
                        if isinstance(result, Exception):
                            logger.error(f"[BG]   Retry for '{empty_options[idx].label}' failed: {result}")
                        elif result:
                            all_skeleton_tasks.extend(result)

                    for i, t in enumerate(all_skeleton_tasks):
                        t.order = i + 1

            # Merge skeleton usage trackers
            _combined_skel = UsageTracker()
            _total_skel_ms = 0
            for _st in _skeleton_trackers:
                _combined_skel.records.extend(_st.records)
                if _st.latency_ms is not None:
                    _total_skel_ms += _st.latency_ms
            _combined_skel._end_time = _combined_skel._start_time + (_total_skel_ms / 1000.0)
            _usage_entries.append(("plot_generation:skeleton", _combined_skel))

            # Final safety net: fallback for any still-empty options
            options_with_tasks = {t.grouping_value for t in all_skeleton_tasks}
            still_empty_options = [o for o in proposed_options if _opt_slug(o.label) not in options_with_tasks]
            if still_empty_options:
                fallback_order = len(all_skeleton_tasks) + 1
                for eo in still_empty_options:
                    logger.warning(f"[BG]   Option '{eo.label}' has no tasks — creating fallback skeleton")
                    fallback_title = eo.description if eo.description else eo.label
                    all_skeleton_tasks.append(TaskSkeleton(
                        title=fallback_title,
                        grouping_value=_opt_slug(eo.label),
                        order=fallback_order,
                    ))
                    fallback_order += 1

            # Build ArchitectOutput for downstream compatibility
            skeleton = ArchitectOutput(grouping=proposed_grouping, tasks=all_skeleton_tasks)

            logger.info(
                f"[BG]   Total: {len(skeleton.tasks)} task skeletons across {num_options} options"
            )
            logger.info(f"[BG]   Duration: {time.monotonic() - step_start:.1f}s")

            # Emit skeleton tasks — titles appear on the board
            for skel_task in skeleton.tasks:
                task.emit({
                    "type": "task",
                    "data": {
                        "title": skel_task.title,
                        "grouping_option_id": option_id_map.get(skel_task.grouping_value),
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
                    f"- Groups represent: {shape_spec.phase_semantics}\n"
                    f"- Task details should emphasize: {shape_spec.task_detail_focus}"
                )

                adapter = get_intent_adapter(classification.intent)
                intent_block = adapter.to_prompt_block() if adapter else ""
                skeletons_list = [s.model_dump() for s in skeleton.tasks]
                skeleton_list_str = "\n".join(
                    f"{s['order']}. [{s['grouping_value']}] {s['title']}" for s in skeletons_list
                )
                # Build custom properties prompt block for enricher
                from app.ai.engine import _build_custom_properties_block
                _custom_props_block = _build_custom_properties_block(proposed_custom_properties) if proposed_custom_properties else ""

                from app.ai.prompts import get_dependency_rules, get_artifact_hint_rules, DOCUMENT_ENRICHER_ADDENDUM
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
                    dependency_rules=get_dependency_rules(classification.content_mode),
                    artifact_hint_rules=get_artifact_hint_rules(classification.generation_depth),
                )
                if classification.output_shape == "document":
                    enricher_system += DOCUMENT_ENRICHER_ADDENDUM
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

                        # Emit batch started event for frontend progress
                        task.emit({
                            "type": "enrich_batch_started",
                            "data": {"batch": idx + 1, "total_batches": len(batches), "titles": batch_titles},
                        })

                        # Create on_retry closure to emit retry events
                        def _on_retry(attempt: int, max_attempts: int, error: Exception) -> None:
                            reason = "validation_error" if "validat" in str(error).lower() else type(error).__name__
                            task.emit({
                                "type": "enrich_batch_retry",
                                "data": {
                                    "batch": idx + 1,
                                    "attempt": attempt,
                                    "max_attempts": max_attempts,
                                    "titles": batch_titles,
                                    "reason": reason,
                                },
                            })

                        enriched_ok = False
                        _enrich_t0 = time.monotonic()
                        try:
                            with track_usage() as _t_enrich:
                                batch_tasks = await enricher_agent._enrich_single_batch(
                                    enricher_system, prompt, batch, all_titles, idx,
                                    on_retry=_on_retry,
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
            # so the plot still saves with at least titles and grouping values.
            enriched_tasks = enricher_result.tasks

            # After enrichment, coerce grouping_values back to skeleton ground truth
            title_to_skeleton_slug = {
                s.title.lower().strip(): s.grouping_value for s in skeleton.tasks
            }
            order_to_skeleton_slug = {
                s.order: s.grouping_value for s in skeleton.tasks
            }
            valid_slugs = set(option_id_map.keys())
            from rapidfuzz import process as _rfp

            for et in enriched_tasks:
                if et.grouping_value not in valid_slugs:
                    # Try exact title match first
                    correct_slug = title_to_skeleton_slug.get(et.title.lower().strip())
                    if not correct_slug:
                        # Try order match
                        correct_slug = order_to_skeleton_slug.get(et.order)
                    if not correct_slug:
                        # Try fuzzy title match as last resort before dumping to first option
                        skel_titles = list(title_to_skeleton_slug.keys())
                        if skel_titles:
                            match = _rfp.extractOne(et.title.lower().strip(), skel_titles, score_cutoff=50)
                            if match:
                                correct_slug = title_to_skeleton_slug[match[0]]
                    if correct_slug:
                        logger.warning(f"[BG] Coerced grouping_value '{et.grouping_value}' → '{correct_slug}' for task '{et.title}'")
                        et.grouping_value = correct_slug
                    else:
                        # Truly unrecognized — try to keep original slug if it's close to a valid one
                        slug_match = _rfp.extractOne(et.grouping_value, list(valid_slugs), score_cutoff=50)
                        if slug_match:
                            logger.warning(f"[BG] Fuzzy-matched slug '{et.grouping_value}' → '{slug_match[0]}' for task '{et.title}'")
                            et.grouping_value = slug_match[0]
                        else:
                            first_slug = _opt_slug(proposed_options[0].label)
                            logger.warning(f"[BG] Unknown slug '{et.grouping_value}' for task '{et.title}', assigning to first option")
                            et.grouping_value = first_slug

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
                            grouping_value=skel.grouping_value,
                            order=skel.order,
                            status="todo",
                            priority=None,
                            estimate_hours=fallback_hours,
                            blocked_by_titles=[],
                            checklist=[],
                            acceptance_criteria=[],
                            role=None,
                            artifact_hints=[],
                        ))

            # Final validation: ensure every option has at least 1 enriched task.
            # If a group is empty, pull its skeleton tasks as fallback instead of
            # creating a generic placeholder.
            enriched_option_slugs = {et.grouping_value for et in enriched_tasks}
            for opt in proposed_options:
                opt_s = _opt_slug(opt.label)
                if opt_s not in enriched_option_slugs:
                    from app.ai.config import FALLBACK_ESTIMATE_HOURS
                    _fb_hours = FALLBACK_ESTIMATE_HOURS.get(classification.complexity, 4.0)
                    # Find skeleton tasks for this group
                    group_skeletons = [s for s in skeleton.tasks if s.grouping_value == opt_s]
                    if group_skeletons:
                        logger.warning(f"[BG]   Option '{opt.label}' lost all enriched tasks — restoring {len(group_skeletons)} from skeletons")
                        for gs in group_skeletons:
                            enriched_tasks.append(EnrichedTask(
                                title=gs.title,
                                description=f"{gs.title}.",
                                grouping_value=opt_s,
                                order=gs.order,
                                status="todo",
                                priority=None,
                                estimate_hours=_fb_hours,
                                blocked_by_titles=[],
                                checklist=[],
                                acceptance_criteria=[],
                                role=None,
                                artifact_hints=[],
                            ))
                    else:
                        logger.warning(f"[BG]   Option '{opt.label}' has no skeleton or enriched tasks — creating minimal fallback")
                        fallback_title = opt.description if opt.description else opt.label
                        enriched_tasks.append(EnrichedTask(
                            title=fallback_title,
                            description=f"{fallback_title}.",
                            grouping_value=opt_s,
                            order=len(enriched_tasks) + 1,
                            status="todo",
                            priority=None,
                            estimate_hours=_fb_hours,
                            blocked_by_titles=[],
                            checklist=[],
                            acceptance_criteria=[],
                            role=None,
                            artifact_hints=[],
                        ))

            # ── Post-enrichment: fill missing custom property values with defaults ──
            if proposed_custom_properties:
                _prop_slug_set = set()
                for cpd in proposed_custom_properties:
                    slug = cpd.slug if hasattr(cpd, "slug") else cpd.get("slug", "")
                    if slug:
                        _prop_slug_set.add(slug)

                if _prop_slug_set:
                    _filled_count = 0
                    _tasks_with_gaps = 0
                    for et in enriched_tasks:
                        existing_slugs = {v.slug for v in et.custom_property_values}
                        missing_slugs = _prop_slug_set - existing_slugs
                        if missing_slugs:
                            _tasks_with_gaps += 1
                            logger.warning(
                                f"[BG]   Task '{et.title}' missing properties: {missing_slugs} "
                                f"(has: {existing_slugs})"
                            )
                            from app.ai.schemas import TaskPropertyValue as TPV
                            for ms in missing_slugs:
                                # Find the property def to determine default
                                cpd_match = next(
                                    (c for c in proposed_custom_properties
                                     if (c.slug if hasattr(c, "slug") else c.get("slug")) == ms),
                                    None,
                                )
                                if not cpd_match:
                                    continue
                                ptype = (cpd_match.property_type if hasattr(cpd_match, "property_type")
                                         else cpd_match.get("property_type", "text"))
                                ptype_str = ptype.value if hasattr(ptype, "value") else str(ptype)
                                # Pick a sensible default by type
                                if ptype_str == "select":
                                    opts = (cpd_match.options if hasattr(cpd_match, "options")
                                            else cpd_match.get("options", []))
                                    if opts:
                                        first = opts[0]
                                        default_val = first if isinstance(first, str) else getattr(first, "label", str(first))
                                    else:
                                        continue
                                elif ptype_str == "number":
                                    default_val = 0
                                elif ptype_str == "checkbox":
                                    default_val = False
                                elif ptype_str in ("text", "url"):
                                    default_val = ""
                                else:
                                    continue  # skip date — no good default
                                et.custom_property_values.append(TPV(slug=ms, value=default_val))
                                _filled_count += 1
                    if _filled_count:
                        logger.info(
                            f"[BG]   Filled {_filled_count} missing custom property values with defaults "
                            f"across {_tasks_with_gaps}/{len(enriched_tasks)} tasks"
                        )
                    else:
                        logger.info(f"[BG]   All {len(enriched_tasks)} tasks have all {len(_prop_slug_set)} custom properties ✓")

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
                    "grouping_value": et.grouping_value,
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
                groups=[o.model_dump() for o in proposed_options],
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
                grouping=proposed_grouping,
                task_data_list=task_data_list,
                dependencies=dependencies,
                sched_result=sched_result,
                validation=validation,
                existing_plot_id=plot_id_uuid,
                grouping_option_id_map=option_id_map,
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

            # ── Select starter artifacts (produce-mode bulk generation is on-demand via Run) ──
            starter_artifact_hints = _select_starter_artifacts(task_data_list)

            # ── Document shape fallback: ensure hero artifact exists ──
            if classification.output_shape == "document" and not starter_artifact_hints and task_data_list:
                first_task = task_data_list[0]
                starter_artifact_hints = [{
                    "task_title": first_task["title"],
                    "task_id": first_task["id"],
                    "type": "document",
                    "title": f"Complete {classification.title}",
                    "group": first_task.get("grouping_value", ""),
                    "priority": "high",
                    "order": 1,
                }]
                logger.info("[BG]   Document shape: injected fallback hero artifact")

            # ── Complete ──
            logger.info("[BG] ══ Complete ══")
            logger.info(f"[BG]   Total pipeline: {time.monotonic() - pipeline_start:.1f}s")
            total_hours = sum(td.get("estimate_hours", 0) for td in task_data_list)
            option_labels = [o.label for o in proposed_options]

            task.emit({
                "type": "complete",
                "data": {
                    "plot_id": str(plot.id),
                    "key": plot.key,
                    "title": plot.name,
                    "description": plot.description,
                    "total_tasks": len(task_data_list),
                    "total_hours": round(total_hours, 1),
                    "duration_days": sched_result.get("duration_days", 0),
                    "start_date": sched_result["start_date"].isoformat() if sched_result.get("start_date") else None,
                    "end_date": sched_result["end_date"].isoformat() if sched_result.get("end_date") else None,
                    "score": validation.score,
                    "groups": option_labels,
                    "warnings": validation.warnings,
                    "risks": validation.risks,
                    "starter_artifact_total": len(starter_artifact_hints),
                    "generation_depth": classification.generation_depth,
                },
            })

            # ── Phase 6: Starter Artifacts — generate artifacts in background ──
            if starter_artifact_hints:
                logger.info(f"[BG] ══ Starter Artifacts: {len(starter_artifact_hints)} artifacts ══")

                # Create engine instance for artifact generation
                from app.ai.engine import DecompositionEngine, _resolve_artifact_type_enum
                from app.blocks import block_registry
                from app.models.generation_job import GenerationJob as GenJob
                from app.models.artifact import Artifact as ArtifactModel
                from sqlalchemy import select as sa_select, update as sa_update
                from app.models.base import utcnow as _utcnow
                from app.bgtasks.artifacts import classify_error

                starter_engine = DecompositionEngine()

                # Build title→task_data mapping for context
                title_to_task_data = {td["title"]: td for td in task_data_list}

                # Load real task IDs from DB (task_data_list IDs were pre-assigned UUIDs used in DB write)
                db_tasks_result = await db.execute(
                    sa_select(TaskModel).where(TaskModel.plot_id == plot.id)
                )
                db_tasks = db_tasks_result.scalars().all()
                title_to_db_task = {t.title: t for t in db_tasks}
                all_task_titles = [t.title for t in db_tasks]

                # ── Create GenerationJob for starter artifacts ──
                starter_job = GenJob(
                    id=uuid.uuid4(),
                    plot_id=plot.id,
                    created_by_id=user_id,
                    status="running",
                    total_artifacts=len(starter_artifact_hints),
                    started_at=_utcnow(),
                    last_heartbeat_at=_utcnow(),
                    state_log=[{"ts": _utcnow().isoformat(), "to": "running", "reason": "starter_artifacts"}],
                )
                db.add(starter_job)

                # ── Create placeholder Artifact rows ──
                starter_placeholder_ids: dict[int, uuid.UUID] = {}  # idx -> artifact_id
                for idx, hint in enumerate(starter_artifact_hints):
                    db_task = title_to_db_task.get(hint["task_title"])
                    if not db_task:
                        continue
                    art_id = uuid.uuid4()
                    starter_placeholder_ids[idx] = art_id
                    htype = hint["type"]
                    block = block_registry.get_artifact_type(htype)
                    placeholder = ArtifactModel(
                        id=art_id,
                        title=hint["title"],
                        artifact_type=_resolve_artifact_type_enum(htype),
                        artifact_type_key=htype,
                        content={},
                        type_label=block.label if block else htype.replace("_", " ").title(),
                        type_color=block.color if block else "#6b7280",
                        icon=block.icon if block else None,
                        is_generated=False,
                        is_suggested=True,
                        from_suggestion=True,
                        suggestion_title=hint["title"],
                        extra_data={},
                        task_id=db_task.id,
                        created_by_id=user_id,
                        generation_status="pending",
                        generation_job_id=starter_job.id,
                    )
                    db.add(placeholder)

                await db.commit()

                task.emit({"type": "starter_artifact_started", "data": {
                    "total": len(starter_artifact_hints),
                    "job_id": str(starter_job.id),
                }})

                starter_semaphore = asyncio.Semaphore(5)
                starter_artifacts_generated = 0
                starter_artifacts_failed = 0

                async def _generate_starter_artifact(idx: int, hint: dict):
                    nonlocal starter_artifacts_generated, starter_artifacts_failed
                    artifact_title = hint["title"]
                    artifact_type = hint["type"]
                    task_title = hint["task_title"]
                    placeholder_id = starter_placeholder_ids.get(idx)

                    try:
                        async with starter_semaphore:
                            db_task = title_to_db_task.get(task_title)
                            if not db_task:
                                logger.warning(f"[BG] Starter artifact: task '{task_title}' not found in DB, skipping")
                                starter_artifacts_failed += 1
                                # Update job failed counter
                                async with async_session_maker() as adb:
                                    if placeholder_id:
                                        await adb.execute(
                                            sa_update(ArtifactModel).where(ArtifactModel.id == placeholder_id)
                                            .values(generation_status="failed", generation_error="Task not found in DB")
                                        )
                                    await adb.execute(
                                        sa_update(GenJob).where(GenJob.id == starter_job.id)
                                        .values(failed_artifacts=GenJob.failed_artifacts + 1)
                                    )
                                    await adb.commit()
                                task.emit({
                                    "type": "starter_artifact_failed",
                                    "data": {"artifact_title": artifact_title, "current": idx + 1, "total": len(starter_artifact_hints)},
                                })
                                return

                            # Mark placeholder as generating
                            if placeholder_id:
                                async with async_session_maker() as adb:
                                    await adb.execute(
                                        sa_update(ArtifactModel).where(ArtifactModel.id == placeholder_id)
                                        .values(generation_status="generating", generation_started_at=_utcnow())
                                    )
                                    await adb.commit()

                            td = title_to_task_data.get(task_title, {})
                            neighbor_titles = [t for t in all_task_titles if t != task_title][:5]

                            # Use a fresh DB session per artifact — atomic placeholder
                            # replacement happens in same session before commit.
                            async with async_session_maker() as art_db:
                                artifact = await starter_engine.generate_artifact_with_context(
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
                                    from_suggestion=True,
                                    suggestion_title=artifact_title,
                                )

                                # Atomic: delete placeholder, tag real artifact, increment counter
                                if placeholder_id:
                                    ph = await art_db.get(ArtifactModel, placeholder_id)
                                    if ph:
                                        await art_db.delete(ph)
                                artifact.generation_status = "completed"
                                artifact.generation_job_id = starter_job.id
                                await art_db.execute(
                                    sa_update(GenJob).where(GenJob.id == starter_job.id)
                                    .values(completed_artifacts=GenJob.completed_artifacts + 1)
                                )
                                await art_db.commit()

                            starter_artifacts_generated += 1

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
                                "type": "starter_artifact_complete",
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
                                    "total": len(starter_artifact_hints),
                                },
                            })
                            logger.info(f"[BG]   Starter artifact {idx + 1}/{len(starter_artifact_hints)}: '{artifact_title}' OK")

                    except Exception as e:
                        starter_artifacts_failed += 1
                        error_code = classify_error(e)
                        logger.warning(f"[BG]   Starter artifact {idx + 1}/{len(starter_artifact_hints)}: '{artifact_title}' FAILED ({error_code}): {e}")
                        # Update placeholder to failed
                        if placeholder_id:
                            try:
                                async with async_session_maker() as adb:
                                    await adb.execute(
                                        sa_update(ArtifactModel).where(ArtifactModel.id == placeholder_id)
                                        .values(
                                            generation_status="failed",
                                            generation_error=str(e)[:500],
                                            generation_error_code=error_code,
                                        )
                                    )
                                    await adb.execute(
                                        sa_update(GenJob).where(GenJob.id == starter_job.id)
                                        .values(failed_artifacts=GenJob.failed_artifacts + 1)
                                    )
                                    await adb.commit()
                            except Exception as db_err:
                                logger.error(f"[BG] Failed to update placeholder on error: {db_err}")
                        task.emit({
                            "type": "starter_artifact_failed",
                            "data": {"artifact_title": artifact_title, "current": idx + 1, "total": len(starter_artifact_hints)},
                        })

                await asyncio.gather(
                    *[_generate_starter_artifact(idx, hint) for idx, hint in enumerate(starter_artifact_hints)],
                    return_exceptions=True,
                )

                # Finalize the starter job — mark failed if ALL artifacts failed
                starter_final_status = "failed" if starter_artifacts_generated == 0 and starter_artifacts_failed > 0 else "completed"
                async with async_session_maker() as adb:
                    await adb.execute(
                        sa_update(GenJob).where(GenJob.id == starter_job.id)
                        .values(
                            status=starter_final_status,
                            finished_at=_utcnow(),
                            state_log=GenJob.state_log + [
                                {"ts": _utcnow().isoformat(), "to": starter_final_status, "reason": "starter_done"}
                            ],
                        )
                    )
                    await adb.commit()

                task.emit({
                    "type": "starter_artifact_done",
                    "data": {"total_generated": starter_artifacts_generated, "total_failed": starter_artifacts_failed},
                })
                logger.info(f"[BG]   Starter artifacts complete: {starter_artifacts_generated} generated, {starter_artifacts_failed} failed")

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


def _select_starter_artifacts(task_data_list: list[dict], max_artifacts: int = 10) -> list[dict]:
    """Select top starter artifacts, maximizing type and group diversity."""
    candidates = []
    for td in task_data_list:
        for hint in td.get("artifact_hints", []):
            candidates.append({
                "task_title": td["title"],
                "task_id": td["id"],
                "type": hint.get("type", "document"),
                "title": hint.get("title", f"{td['title']} artifact"),
                "group": td.get("grouping_value", ""),
                "priority": td.get("priority", "medium"),
            })

    if not candidates:
        return []

    # Score: priority weight + type diversity + group diversity
    priority_weights = {"urgent": 5, "high": 4, "medium": 3, "low": 2}
    types_seen: set[str] = set()
    groups_seen: set[str] = set()
    scored = []

    for c in candidates:
        score = priority_weights.get(c["priority"], 3)
        if c["type"] not in types_seen:
            score += 2  # type diversity bonus
        if c["group"] not in groups_seen:
            score += 1  # group diversity bonus
        scored.append((score, c))
        types_seen.add(c["type"])
        groups_seen.add(c["group"])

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
