"""
Agents
======
All decomposition agents. Each takes typed input, calls the LLM,
returns typed output aligned with your existing DB models.
"""

import asyncio
import logging
from datetime import date

from pydantic import BaseModel, Field
from rapidfuzz import fuzz, process

from app.ai.client import LLMClient, ChatStreamResult, llm, fast_llm
from app.ai.schemas import (
    Classification,
    ArchitectOutput,
    EnrichedTask,
    EnricherOutput,
    PlannerOutput,
    ValidationResult,
    ChatAction,
    ChatResponse,
    PlotChatIntent,
    UnifiedSurgeonOutput,
    ProgressReport,
    ResearchResult,
    ReviewResult,
    CommunicationOutput,
)
from app.ai.prompts import (
    ROUTER_SYSTEM,
    ARCHITECT_SYSTEM,
    ENRICHER_SYSTEM,
    PLANNER_SYSTEM,
    ARTIFACT_SYSTEM,
    _DEFAULT_TYPE_INSTRUCTIONS,
    CHAT_SYSTEM,
    PLOT_INTENT_ROUTER_SYSTEM,
    get_artifact_hint_rules,
    PLOT_READ_SYSTEM,
    UNIFIED_SURGEON_SYSTEM,
    PROGRESS_SYSTEM,
    RESEARCH_SYSTEM,
    REVIEW_SYSTEM,
    COMMUNICATION_SYSTEM,
    get_task_title_rules,
    get_dependency_rules,
    get_custom_property_rules,
)
from app.blocks import block_registry
from app.ai.domains import get_intent_adapter
from app.ai.graph import build_dag, topological_schedule, critical_path, validate_dag, add_workdays
from app.ai.shapes import get_shape_spec
from app.ai.config import (
    get_group_target, OPTION_COLORS_STR, HOURS_PER_WORKDAY,
    ENRICHER_BATCH_SIZE, ENRICHER_MAX_CONCURRENT,
    MAX_TOKENS_ROUTER, MAX_TOKENS_ARCHITECT, MAX_TOKENS_ENRICHER_MIN,
    MAX_TOKENS_ENRICHER_PER_TASK, MAX_TOKENS_ENRICHER_MAX, MAX_TOKENS_PLANNER,
    MAX_TOKENS_SURGEON, MAX_TOKENS_ARTIFACT, MAX_TOKENS_CHAT,
    MAX_TOKENS_INTENT_ROUTER, MAX_TOKENS_PROGRESS, MAX_TOKENS_RESEARCH,
    MAX_TOKENS_REVIEW, MAX_TOKENS_COMMUNICATION,
    TEMP_CLASSIFICATION, TEMP_MODIFICATION, TEMP_DETAILS,
    TEMP_STRUCTURE, TEMP_CREATIVE,
)

logger = logging.getLogger("app.ai.agents")


# =============================================================================
# AGENT 0: ROUTER
# =============================================================================

class RouterAgent:
    """Classify the prompt → domain, complexity, task targets."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        prompt: str,
        team_size: int | None = None,
        target_date: str | None = None,
    ) -> Classification:
        user_msg = f"Classify this plot:\n\n{prompt}"
        if team_size:
            user_msg += f"\n\nTeam size: {team_size}"
        if target_date:
            user_msg += f"\n\nTarget completion date: {target_date}"

        result = await self.llm.generate_structured(
            system=ROUTER_SYSTEM,
            user=user_msg,
            output_model=Classification,
            max_tokens=MAX_TOKENS_ROUTER,
            temperature=TEMP_CLASSIFICATION,
        )
        logger.info(
            f"[Router] intent={result.intent} complexity={result.complexity} "
            f"tasks={result.task_target} groups={result.group_target} "
            f"shape={result.output_shape}"
        )
        return result


# =============================================================================
# AGENT 1: ARCHITECT
# =============================================================================

class ArchitectAgent:
    """Generate plot skeleton: grouping + task titles + ordering."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        prompt: str,
        classification: Classification,
    ) -> ArchitectOutput:
        adapter = get_intent_adapter(classification.intent)
        intent_block = adapter.to_prompt_block() if adapter else "No domain-specific knowledge available."
        assumptions_block = ""
        if classification.assumptions:
            assumptions_block = "ASSUMPTIONS BEING MADE:\n" + "\n".join(
                f"- {a}" for a in classification.assumptions
            )

        shape_spec = get_shape_spec(classification.output_shape)
        shape_guidance = (
            f"OUTPUT SHAPE: {shape_spec.name}\n"
            f"- Groups represent: {shape_spec.phase_semantics}\n"
            f"- Task details should emphasize: {shape_spec.task_detail_focus}"
        )

        group_target = get_group_target(classification.output_shape, classification.group_target)

        system = ARCHITECT_SYSTEM.format(
            prompt=prompt,
            intent=classification.intent,
            complexity=classification.complexity,
            task_target=classification.task_target,
            group_target=group_target,
            time_horizon_days=classification.time_horizon_days,
            intent_knowledge=intent_block,
            assumptions_block=assumptions_block,
            shape_guidance=shape_guidance,
            option_colors=OPTION_COLORS_STR,
            task_title_rules=get_task_title_rules(classification.content_mode),
            custom_property_rules=get_custom_property_rules(classification.generation_depth),
        )

        result = await self.llm.generate_structured(
            system=system,
            user=f"Generate the plot structure for: {prompt}",
            output_model=ArchitectOutput,
            max_tokens=MAX_TOKENS_ARCHITECT,
            temperature=TEMP_STRUCTURE,
        )

        # Validate: retry if too few tasks
        if len(result.tasks) < classification.task_target * 0.4:
            logger.warning(
                f"[Architect] Only {len(result.tasks)} tasks, target {classification.task_target}. Retrying."
            )
            result = await self.llm.generate_structured(
                system=system,
                user=(
                    f"Generate the plot structure for: {prompt}\n\n"
                    f"IMPORTANT: Generate at least {classification.task_target} tasks. "
                    f"You only generated {len(result.tasks)} last time."
                ),
                output_model=ArchitectOutput,
                max_tokens=MAX_TOKENS_ARCHITECT,
                temperature=TEMP_CREATIVE,
            )

        logger.info(f"[Architect] {len(result.grouping.options)} groups, {len(result.tasks)} tasks")
        return result


# =============================================================================
# AGENT 2: ENRICHER (Parallelized)
# =============================================================================

class EnricherAgent:
    """
    Add full details to task skeletons.

    Uses parallel processing to enrich multiple batches simultaneously,
    dramatically reducing total time for plot generation.
    """

    BATCH_SIZE = ENRICHER_BATCH_SIZE
    MAX_CONCURRENT = ENRICHER_MAX_CONCURRENT

    def __init__(self, client: LLMClient | None = None):
        # Default to the fast model for enrichment-heavy workloads.
        self.llm = client or fast_llm

    async def run(
        self,
        prompt: str,
        classification: Classification,
        skeletons: list[dict],
        memory_context: str = "",
        custom_properties_block: str = "",
    ) -> EnricherOutput:
        adapter = get_intent_adapter(classification.intent)
        intent_block = adapter.to_prompt_block() if adapter else ""

        shape_spec = get_shape_spec(classification.output_shape)
        shape_guidance = (
            f"OUTPUT SHAPE: {shape_spec.name}\n"
            f"- Groups represent: {shape_spec.phase_semantics}\n"
            f"- Task details should emphasize: {shape_spec.task_detail_focus}"
        )

        skeleton_list = "\n".join(
            f"{s['order']}. [{s['grouping_value']}] {s['title']}" for s in skeletons
        )

        system = ENRICHER_SYSTEM.format(
            prompt=prompt,
            intent=classification.intent,
            task_count=classification.task_target,
            time_horizon_days=classification.time_horizon_days,
            is_work=classification.is_work,
            skeleton_list=skeleton_list,
            intent_knowledge=intent_block,
            shape_guidance=shape_guidance,
            memory_context=memory_context,
            custom_properties_block=custom_properties_block,
            dependency_rules=get_dependency_rules(classification.content_mode),
            artifact_hint_rules=get_artifact_hint_rules(classification.generation_depth),
        )

        # Always use parallel processing for speed
        all_titles = [s["title"] for s in skeletons]

        # Create batches
        batches = []
        for i in range(0, len(skeletons), self.BATCH_SIZE):
            batches.append(skeletons[i:i + self.BATCH_SIZE])

        logger.info(f"[Enricher] Processing {len(skeletons)} tasks in {len(batches)} parallel batches")

        # Process batches in parallel with concurrency limit
        semaphore = asyncio.Semaphore(self.MAX_CONCURRENT)

        async def enrich_batch(batch_idx: int, batch: list[dict]) -> list[EnrichedTask]:
            async with semaphore:
                return await self._enrich_single_batch(
                    system, prompt, batch, all_titles, batch_idx
                )

        # Run all batches in parallel
        tasks = [
            enrich_batch(idx, batch)
            for idx, batch in enumerate(batches)
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        # Collect results, handling any errors
        all_tasks = []
        for idx, result in enumerate(results):
            if isinstance(result, Exception):
                logger.error(f"[Enricher] Batch {idx + 1} failed: {result}")
                # Continue with other batches
            else:
                all_tasks.extend(result)

        logger.info(f"[Enricher] {len(all_tasks)} tasks enriched in parallel")
        return EnricherOutput(tasks=all_tasks)

    async def _enrich_single_batch(
        self,
        system: str,
        prompt: str,
        batch: list[dict],
        all_titles: list[str],
        batch_idx: int,
        on_retry: "Callable[[int, int, Exception], None] | None" = None,
    ) -> list[EnrichedTask]:
        """Enrich a single batch of tasks."""
        batch_titles = {s["title"] for s in batch}
        other_titles = [t for t in all_titles if t not in batch_titles]

        # Extract custom properties list from system prompt to reinforce in user message
        _cp_reminder = ""
        if "EXISTING CUSTOM PROPERTIES:" in system:
            _cp_start = system.index("EXISTING CUSTOM PROPERTIES:")
            _cp_end = system.find("\n\n", _cp_start)
            if _cp_end == -1:
                _cp_end = len(system)
            _cp_block = system[_cp_start:_cp_end].strip()
            # Extract just the property slugs
            import re as _re
            _slugs = _re.findall(r'slug: ([^,)]+)', _cp_block)
            if _slugs:
                _cp_reminder = (
                    f"\n\nREMINDER: You MUST set custom_property_values for ALL {len(_slugs)} properties "
                    f"({', '.join(_slugs)}) on EVERY task. Do NOT skip any."
                )

        user_msg = (
            f"Enrich ONLY these {len(batch)} tasks:\n"
            + "\n".join(f"- [{s['grouping_value']}] {s['title']}" for s in batch)
            + "\n\nOther tasks in the plot (for dependency context):\n"
            + "\n".join(f"- {t}" for t in other_titles[:15])
            + f"\n\nProject: {prompt}"
            + _cp_reminder
        )

        # Respect the injected client (streaming path can override timeout/model).
        client = self.llm
        token_budget = min(
            MAX_TOKENS_ENRICHER_MAX,
            max(MAX_TOKENS_ENRICHER_MIN, len(batch) * MAX_TOKENS_ENRICHER_PER_TASK),
        )

        result = await client.generate_structured(
            system=system,
            user=user_msg,
            output_model=EnricherOutput,
            max_tokens=token_budget,
            temperature=TEMP_DETAILS,
            on_retry=on_retry,
        )

        logger.info(f"[Enricher] Batch {batch_idx + 1}: {len(result.tasks)} tasks")
        return result.tasks


# =============================================================================
# AGENT: PLANNER (Single-pass: phases + full tasks)
# =============================================================================

class PlannerAgent:
    """
    Single-pass plot generation: grouping + fully-detailed tasks in one LLM call.

    For plots ≤40 tasks: single Sonnet call (~25-35s).
    For plots >40 tasks: generate grouping+titles first, then parallel per-group enrichment.
    """

    # Threshold for switching to parallel strategy (task count)
    PARALLEL_THRESHOLD = 40

    def __init__(self, client: LLMClient | None = None):
        # Use a longer timeout for the Planner — generating 30+ detailed tasks
        # as structured output can take 60-120s depending on model load.
        self.llm = client or LLMClient(timeout=180.0)

    async def run(
        self,
        prompt: str,
        classification: Classification,
        memory_context: str = "",
    ) -> PlannerOutput:
        if classification.task_target <= self.PARALLEL_THRESHOLD:
            return await self._run_single(prompt, classification, memory_context)
        else:
            return await self._run_parallel(prompt, classification, memory_context)

    async def _run_single(
        self,
        prompt: str,
        classification: Classification,
        memory_context: str = "",
    ) -> PlannerOutput:
        """Single LLM call for ≤40 tasks."""
        adapter = get_intent_adapter(classification.intent)
        intent_block = adapter.to_prompt_block() if adapter else "No domain-specific knowledge available."
        assumptions_block = ""
        if classification.assumptions:
            assumptions_block = "ASSUMPTIONS BEING MADE:\n" + "\n".join(
                f"- {a}" for a in classification.assumptions
            )

        shape_spec = get_shape_spec(classification.output_shape)
        shape_guidance = (
            f"OUTPUT SHAPE: {shape_spec.name}\n"
            f"- Groups represent: {shape_spec.phase_semantics}\n"
            f"- Task details should emphasize: {shape_spec.task_detail_focus}"
        )

        group_target = get_group_target(classification.output_shape, classification.group_target)

        system = PLANNER_SYSTEM.format(
            prompt=prompt,
            intent=classification.intent,
            complexity=classification.complexity,
            task_target=classification.task_target,
            group_target=group_target,
            time_horizon_days=classification.time_horizon_days,
            intent_knowledge=intent_block,
            assumptions_block=assumptions_block,
            shape_guidance=shape_guidance,
            option_colors=OPTION_COLORS_STR,
            memory_context=memory_context,
            task_title_rules=get_task_title_rules(classification.content_mode),
            dependency_rules=get_dependency_rules(classification.content_mode),
            artifact_hint_rules=get_artifact_hint_rules(classification.generation_depth),
            custom_property_rules=get_custom_property_rules(classification.generation_depth),
        )

        result = await self.llm.generate_structured(
            system=system,
            user=f"Generate the complete plot (grouping + detailed tasks) for: {prompt}",
            output_model=PlannerOutput,
            max_tokens=MAX_TOKENS_PLANNER,
            temperature=TEMP_STRUCTURE,
        )

        # Validate: retry if too few tasks
        if len(result.tasks) < classification.task_target * 0.4:
            logger.warning(
                f"[Planner] Only {len(result.tasks)} tasks, target {classification.task_target}. Retrying."
            )
            result = await self.llm.generate_structured(
                system=system,
                user=(
                    f"Generate the complete plot (grouping + detailed tasks) for: {prompt}\n\n"
                    f"IMPORTANT: Generate at least {classification.task_target} tasks. "
                    f"You only generated {len(result.tasks)} last time."
                ),
                output_model=PlannerOutput,
                max_tokens=MAX_TOKENS_PLANNER,
                temperature=TEMP_CREATIVE,
            )

        logger.info(f"[Planner] {len(result.grouping.options)} groups, {len(result.tasks)} tasks (single pass)")
        return result

    async def _run_parallel(
        self,
        prompt: str,
        classification: Classification,
        memory_context: str = "",
    ) -> PlannerOutput:
        """Group-parallel strategy for >40 tasks: architect first, then parallel enrichment per group."""
        # Step 1: Generate grouping + task titles (ArchitectOutput)
        architect = ArchitectAgent(client=self.llm)
        skeleton = await architect.run(prompt=prompt, classification=classification)

        # Step 2: Group skeletons by grouping_value for parallel enrichment
        group_tasks: dict[str, list[dict]] = {}
        for task in skeleton.tasks:
            group_tasks.setdefault(task.grouping_value, []).append(task.model_dump())

        adapter = get_intent_adapter(classification.intent)
        intent_block = adapter.to_prompt_block() if adapter else ""
        all_titles = [s.title for s in skeleton.tasks]
        all_skeleton_lines = "\n".join(
            f"{s.order}. [{s.grouping_value}] {s.title}" for s in skeleton.tasks
        )

        shape_spec = get_shape_spec(classification.output_shape)
        shape_guidance = (
            f"OUTPUT SHAPE: {shape_spec.name}\n"
            f"- Groups represent: {shape_spec.phase_semantics}\n"
            f"- Task details should emphasize: {shape_spec.task_detail_focus}"
        )

        from app.ai.engine import _build_custom_properties_block

        # Pass custom property definitions to the enricher so it can generate values
        custom_props_block = _build_custom_properties_block(
            skeleton.custom_properties
        ) if hasattr(skeleton, "custom_properties") and skeleton.custom_properties else ""

        enricher_system = ENRICHER_SYSTEM.format(
            prompt=prompt,
            intent=classification.intent,
            task_count=classification.task_target,
            time_horizon_days=classification.time_horizon_days,
            is_work=classification.is_work,
            skeleton_list=all_skeleton_lines,
            intent_knowledge=intent_block,
            shape_guidance=shape_guidance,
            memory_context=memory_context,
            custom_properties_block=custom_props_block,
            dependency_rules=get_dependency_rules(classification.content_mode),
            artifact_hint_rules=get_artifact_hint_rules(classification.generation_depth),
        )

        semaphore = asyncio.Semaphore(5)

        async def enrich_group(group_value: str, skeletons: list[dict]) -> list[EnrichedTask]:
            async with semaphore:
                batch_titles = {s["title"] for s in skeletons}
                other_titles = [t for t in all_titles if t not in batch_titles]

                user_msg = (
                    f"Enrich ONLY these {len(skeletons)} tasks in group '{group_value}':\n"
                    + "\n".join(f"- [{s['grouping_value']}] {s['title']}" for s in skeletons)
                    + "\n\nOther tasks in the plot (for dependency context):\n"
                    + "\n".join(f"- {t}" for t in other_titles[:15])
                    + f"\n\nProject: {prompt}"
                )

                result = await self.llm.generate_structured(
                    system=enricher_system,
                    user=user_msg,
                    output_model=EnricherOutput,
                    max_tokens=min(
                        MAX_TOKENS_ENRICHER_MAX,
                        max(
                            MAX_TOKENS_ENRICHER_MIN,
                            len(skeletons) * MAX_TOKENS_ENRICHER_PER_TASK,
                        ),
                    ),
                    temperature=TEMP_DETAILS,
                )
                return result.tasks

        # Step 3: Run all group enrichments in parallel
        tasks = [
            enrich_group(group_value, skels)
            for group_value, skels in group_tasks.items()
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        # Step 4: Merge into PlannerOutput
        all_tasks = []
        for idx, result in enumerate(results):
            if isinstance(result, Exception):
                logger.error(f"[Planner] Group enrichment {idx} failed: {result}")
            else:
                all_tasks.extend(result)

        logger.info(f"[Planner] {len(skeleton.grouping.options)} groups, {len(all_tasks)} tasks (parallel)")
        return PlannerOutput(
            grouping=skeleton.grouping,
            tasks=all_tasks,
            custom_properties=skeleton.custom_properties or [],
        )


# =============================================================================
# AGENT 3: SCHEDULER
# =============================================================================

class SchedulerAgent:
    """Assign dates using dependency graph. Mostly algorithmic, no LLM."""

    async def run(
        self,
        task_ids: list[str],
        estimates: dict[str, float],
        dependencies: list[tuple[str, str]],
        plot_start: date | None = None,
        is_work: bool = True,
        scheduler_mode: str = "dag",
    ) -> dict:
        """
        Returns:
            {
                "schedule": {task_id: {"start_day", "end_day", "due_date"}},
                "critical_path": [task_ids],
                "duration_days": int,
                "end_date": str,
                "dag_issues": [str],
            }

        scheduler_mode:
            "dag"  — full dependency graph scheduling (default)
            "slot" — sequential slot ordering, no dependency graph
            "pass" — all tasks start_day=0, end_day=0, due_date=plot_start
        """
        start = plot_start or date.today()

        if scheduler_mode == "pass":
            schedule = {
                tid: {"start_day": 0, "end_day": 0, "due_date": start}
                for tid in task_ids
            }
            logger.info(f"[Scheduler] pass mode: {len(schedule)} tasks, all day 0")
            return {
                "schedule": schedule,
                "critical_path": [],
                "duration_days": 0,
                "start_date": start,
                "end_date": start,
                "dag_issues": [],
            }

        if scheduler_mode == "slot":
            schedule = {}
            current_day = 0
            hours_per_day = HOURS_PER_WORKDAY
            for tid in task_ids:
                hours = estimates.get(tid, 4.0)
                work_days = max(1, round(hours / hours_per_day))
                end_day = current_day + work_days - 1
                due_date = add_workdays(start, end_day, skip_weekends=is_work)
                schedule[tid] = {
                    "start_day": current_day,
                    "end_day": end_day,
                    "due_date": due_date,
                }
                current_day = end_day + 1

            max_end_day = current_day - 1 if current_day > 0 else 0
            end_date = schedule[task_ids[-1]]["due_date"] if schedule else start
            logger.info(f"[Scheduler] slot mode: {len(schedule)} tasks, {max_end_day} days")
            return {
                "schedule": schedule,
                "critical_path": [],
                "duration_days": max_end_day,
                "start_date": start,
                "end_date": end_date,
                "dag_issues": [],
            }

        # Default: DAG mode
        # Build and validate DAG
        G = build_dag(task_ids, dependencies)
        dag_issues = validate_dag(G)
        if dag_issues:
            logger.warning(f"[Scheduler] DAG issues: {dag_issues}")

        # Schedule
        schedule = topological_schedule(
            G, estimates, start, skip_weekends=is_work
        )

        # Critical path
        cp = critical_path(G, estimates)

        # Plot end date
        if schedule:
            max_end_day = max(s["end_day"] for s in schedule.values())
            end_date = schedule[
                max(schedule, key=lambda tid: schedule[tid]["end_day"])
            ]["due_date"]
        else:
            max_end_day = 0
            end_date = start

        logger.info(f"[Scheduler] dag mode: {len(schedule)} tasks scheduled, {max_end_day} days, critical path={len(cp)} tasks")

        return {
            "schedule": schedule,
            "critical_path": cp,
            "duration_days": max_end_day,
            "start_date": start,
            "end_date": end_date,
            "dag_issues": dag_issues,
        }


# =============================================================================
# AGENT 4: VALIDATOR
# =============================================================================

class ValidatorAgent:
    """Quality gates. No LLM — pure rule-based."""

    async def run(
        self,
        tasks: list[dict],
        groups: list[dict],
        classification: Classification,
        dag_issues: list[str],
        output_shape: str = "project",
    ) -> ValidationResult:
        failures = []
        warnings = []
        risks = []

        shape_spec = get_shape_spec(output_shape)
        is_pass_mode = shape_spec.scheduler_mode == "pass"

        # Task count
        target = classification.task_target
        count = len(tasks)
        if count < target * 0.4:
            failures.append(f"Too few tasks: {count} (target: {target})")
        elif count < target * 0.6:
            warnings.append(f"Fewer tasks than expected: {count} (target: {target})")
        elif count > target * 1.5:
            warnings.append(f"More tasks than expected: {count} (target: {target})")

        # Titles
        titles = [c.get("title", "") for c in tasks]
        if len(set(t.lower() for t in titles)) != len(titles):
            warnings.append("Duplicate task titles detected")

        # Groups
        group_counts: dict[str, int] = {}
        for c in tasks:
            g = c.get("grouping_value", "unknown")
            group_counts[g] = group_counts.get(g, 0) + 1

        # Single-task group warning: skip for checklist (1 group is expected)
        # and shapes where uneven distribution is natural (itinerary, budget)
        if output_shape not in ("checklist", "document", "itinerary", "budget"):
            single = [g for g, n in group_counts.items() if n == 1]
            if single:
                warnings.append(f"Groups with only 1 task: {single}")

        giant = [g for g, n in group_counts.items() if n > 15]
        if giant:
            warnings.append(f"Groups with 15+ tasks: {giant}")

        # DAG issues (only relevant for dag mode)
        if shape_spec.scheduler_mode == "dag":
            for issue in dag_issues:
                failures.append(f"Dependency issue: {issue}")

        # Dates — only warn for shapes that use dates (dag/slot)
        if not is_pass_mode:
            undated = [c for c in tasks if not c.get("due_date")]
            if undated:
                warnings.append(f"{len(undated)} tasks missing due dates")

        # Estimates
        unestimated = [c for c in tasks if not c.get("estimate_hours")]
        if unestimated:
            warnings.append(f"{len(unestimated)} tasks without time estimates")

        huge = [c for c in tasks if (c.get("estimate_hours") or 0) > 80]
        if huge:
            warnings.append(f"{len(huge)} tasks with estimates >80h (should be split)")

        # Priority distribution — only check tasks that have a priority set (many may be "none")
        if output_shape not in ("checklist", "routine", "document"):
            priorities = [c.get("priority") for c in tasks if c.get("priority")]
            if len(priorities) > 5 and len(set(priorities)) <= 1:
                warnings.append("All tasks have the same priority — should be distributed")

        # Certainty-based insights
        certainty = classification.certainty
        if certainty == "low":
            risks.append(
                "Plot certainty is low — requirements are vague. "
                "Expect significant revision once details are clarified."
            )
            warnings.append("Consider breaking this into a discovery phase before committing to full execution")
        elif certainty == "medium":
            if classification.assumptions:
                risks.append(
                    f"Plot relies on {len(classification.assumptions)} assumption(s) — "
                    f"verify these before execution"
                )

        # Risks from domain
        total_hours = sum(c.get("estimate_hours", 0) for c in tasks)
        if classification.time_horizon_days and total_hours:
            hours_per_day = total_hours / max(1, classification.time_horizon_days)
            if hours_per_day > 8:
                risks.append(
                    f"Plot requires {hours_per_day:.1f} hours/day — may be unrealistic for timeline"
                )

        # Shape-specific warnings
        if output_shape == "checklist" and len(group_counts) > 1:
            warnings.append("Checklist shape should have only 1 group")
        if output_shape == "itinerary" and len(group_counts) < 2:
            warnings.append("Itinerary shape should have at least 2 groups (days/segments)")
        if output_shape in ("schedule", "itinerary", "routine"):
            dep_count = sum(len(c.get("blocked_by_titles", [])) for c in tasks)
            if count > 0 and dep_count / count > 0.3:
                warnings.append(
                    f"{output_shape} shape has too many dependencies ({dep_count}/{count} tasks) — "
                    f"consider fewer inter-task blocks"
                )
        if output_shape == "budget":
            missing_estimates = sum(1 for c in tasks if not c.get("estimate_hours"))
            if count > 0 and missing_estimates / count > 0.3:
                warnings.append(
                    f"Budget shape has {missing_estimates}/{count} tasks missing cost estimates"
                )
        if output_shape == "document":
            if len(group_counts) > 1:
                warnings.append("Document shape should have only 1 group (Sections)")
            if count < 4:
                warnings.append(f"Document has only {count} sections — most documents need at least 4")
            if count > 20:
                warnings.append(f"Document has {count} sections — consider consolidating to under 20")
            thin_sections = [c for c in tasks if len(c.get("description", "")) < 100]
            if thin_sections:
                warnings.append(
                    f"{len(thin_sections)} section(s) have thin descriptions (<100 chars) — "
                    f"document sections should be substantive prose (200-500 words)"
                )

        # Score
        total_checks = 10
        passed = total_checks - len(failures)
        score = max(0, min(100, int((passed / total_checks) * 100)))

        # Adjust score based on warnings
        score = max(0, score - len(warnings) * 3)

        insights = {
            "total_tasks": count,
            "total_hours": round(total_hours, 1),
            "groups": len(group_counts),
            "tasks_per_group": {g: n for g, n in group_counts.items()},
        }

        logger.info(f"[Validator] score={score}, failures={len(failures)}, warnings={len(warnings)}")

        return ValidationResult(
            passed=len(failures) == 0,
            score=score,
            failures=failures,
            warnings=warnings,
            risks=risks,
            insights=insights,
        )


# =============================================================================
# AGENT 6: ARTIFACT GENERATOR
# =============================================================================

class ArtifactGenAgent:
    """Generate artifacts for individual tasks. On-demand.

    Uses generate_structured() with per-type Pydantic models for consistent output.
    Falls back to raw generate() + JSON parse for unknown types.
    """

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        acceptance_criteria: list[str],
        neighbor_tasks: list[str],
        artifact_type: str,
        artifact_title: str,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
        role: str = "",
        shared_context: str = "",
    ) -> dict:
        """Returns the artifact content as a parsed JSON dict."""
        type_instructions = block_registry.get_artifact_instructions(artifact_type) or _DEFAULT_TYPE_INSTRUCTIONS

        persona_block = (
            f"\n\nASSUME THE ROLE: You are a {role}. Write from this expert perspective "
            f"— use the vocabulary, priorities, and quality standards of a {role}."
        ) if role else ""

        shared_context_block = (
            f"\n\nSHARED PROJECT CONTEXT:\n{shared_context}\n\n"
            "Use the facts, terminology, dates, and names from the shared context above. "
            "All artifacts in this project should reference the same facts consistently."
        ) if shared_context else ""

        system = ARTIFACT_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "",
            task_title=task_title,
            task_description=task_description or "",
            acceptance_criteria="\n".join(f"- {ac}" for ac in acceptance_criteria) or "None specified",
            neighbor_tasks="\n".join(f"- {n}" for n in neighbor_tasks[:10]) or "None",
            artifact_type=artifact_type,
            artifact_title=artifact_title,
            type_instructions=type_instructions,
        ) + persona_block + shared_context_block

        user_msg = f"Generate the {artifact_type}: {artifact_title}"

        # Use structured output when a schema exists for the type (from block registry)
        output_model = block_registry.get_artifact_schema(artifact_type)
        if output_model:
            try:
                if mcp_tools and mcp_tool_executor:
                    result = await self.llm.generate_structured_with_tools(
                        system=system,
                        messages=[{"role": "user", "content": user_msg}],
                        output_model=output_model,
                        tools=mcp_tools,
                        tool_executor=mcp_tool_executor,
                        temperature=TEMP_STRUCTURE,
                        max_tokens=MAX_TOKENS_ARTIFACT,
                    )
                else:
                    result = await self.llm.generate_structured(
                        system=system,
                        user=user_msg,
                        output_model=output_model,
                        temperature=TEMP_STRUCTURE,
                        max_tokens=MAX_TOKENS_ARTIFACT,
                    )
                content = result.model_dump()
                logger.info(f"[ArtifactGen] Generated {artifact_type} (structured): {artifact_title}")
                return content
            except Exception as e:
                logger.warning(
                    f"[ArtifactGen] Structured generation failed for {artifact_type}, "
                    f"falling back to raw: {e}"
                )

        # Fallback: raw generate + JSON parse
        if mcp_tools and mcp_tool_executor:
            raw = await self.llm.generate_with_tools(
                system=system,
                messages=[{"role": "user", "content": user_msg}],
                tools=mcp_tools,
                tool_executor=mcp_tool_executor,
                temperature=TEMP_STRUCTURE,
                max_tokens=MAX_TOKENS_ARTIFACT,
            )
        else:
            raw = await self.llm.generate(
                system=system,
                user=user_msg,
                temperature=TEMP_STRUCTURE,
                max_tokens=MAX_TOKENS_ARTIFACT,
            )

        import json
        try:
            cleaned = raw.strip()
            if cleaned.startswith("```"):
                cleaned = cleaned.split("\n", 1)[1]
            if cleaned.endswith("```"):
                cleaned = cleaned.rsplit("```", 1)[0]
            content = json.loads(cleaned.strip())
        except (json.JSONDecodeError, IndexError):
            content = {"content": raw}

        logger.info(f"[ArtifactGen] Generated {artifact_type} (raw): {artifact_title}")
        return content


# =============================================================================
# AGENT 7: CHAT
# =============================================================================

class ChatAgent:
    """Contextual chat within a task thread. Returns structured response with optional actions."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        task_status: str,
        task_priority: str,
        task_phase: str,
        checklist: list[dict],
        related_tasks: list[str],
        conversation_history: list[dict],
        user_message: str,
        due_date: str = "",
        estimate_hours: float | None = None,
        role: str = "",
        acceptance_criteria: list[str] | None = None,
        artifacts: list[str] | None = None,
        integration_prompt_block: str = "",
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ) -> dict:
        """Returns {"message": str, "actions": list[dict]}"""
        checklist_block = ""
        if checklist:
            items = "\n".join(
                f"  [{i}] [{'x' if item.get('checked') else ' '}] {item.get('title', '')}"
                for i, item in enumerate(checklist)
            )
            checklist_block = f"CHECKLIST:\n{items}"

        related_block = ""
        if related_tasks:
            related_block = "RELATED TASKS:\n" + "\n".join(f"- {t}" for t in related_tasks[:8])

        due_date_block = f"Due Date: {due_date}" if due_date else ""
        estimate_block = f"Estimate: {estimate_hours}h" if estimate_hours else ""
        role_block = f"Role: {role}" if role else ""

        ac_block = ""
        if acceptance_criteria:
            ac_block = "ACCEPTANCE CRITERIA:\n" + "\n".join(f"- {ac}" for ac in acceptance_criteria)

        att_block = ""
        if artifacts:
            att_block = "EXISTING ARTIFACTS:\n" + "\n".join(f"- {a}" for a in artifacts)

        system = CHAT_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "",
            task_title=task_title,
            task_description=task_description or "",
            task_status=task_status,
            task_priority=task_priority,
            task_phase=task_phase or "Unassigned",
            due_date_block=due_date_block,
            estimate_block=estimate_block,
            role_block=role_block,
            checklist_block=checklist_block,
            acceptance_criteria_block=ac_block,
            artifacts_block=att_block,
            related_tasks_block=related_block,
        )

        # Append integration tool descriptions if available
        if integration_prompt_block:
            system += integration_prompt_block

        # Build messages array with history
        messages = []
        for msg in conversation_history[-20:]:
            messages.append({
                "role": msg["role"],
                "content": msg["content"],
            })
        messages.append({"role": "user", "content": user_message})

        if mcp_tools and mcp_tool_executor:
            result = await self.llm.generate_structured_with_tools(
                system=system,
                messages=messages,
                output_model=ChatResponse,
                tools=mcp_tools,
                tool_executor=mcp_tool_executor,
                max_tokens=MAX_TOKENS_CHAT,
                temperature=TEMP_CREATIVE,
            )
        else:
            result = await self.llm.generate_chat_structured(
                system=system,
                messages=messages,
                output_model=ChatResponse,
                max_tokens=MAX_TOKENS_CHAT,
                temperature=TEMP_CREATIVE,
            )
        logger.info(
            f"[Chat] Response generated ({len(result.message)} chars, "
            f"{len(result.actions)} actions)"
        )
        return {
            "message": result.message,
            "actions": [a.model_dump() for a in result.actions],
        }

    async def run_stream(
        self,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        task_status: str,
        task_priority: str,
        task_phase: str,
        checklist: list[dict],
        related_tasks: list[str],
        conversation_history: list[dict],
        user_message: str,
        due_date: str = "",
        estimate_hours: float | None = None,
        role: str = "",
        acceptance_criteria: list[str] | None = None,
        artifacts: list[str] | None = None,
        integration_prompt_block: str = "",
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ):
        """Stream text deltas, then yield final result dict.

        Falls back to non-streaming ``run()`` when MCP tools are present.
        """
        # MCP tools require the agentic loop — fall back to non-streaming
        if mcp_tools and mcp_tool_executor:
            result = await self.run(
                plot_title=plot_title,
                plot_description=plot_description,
                task_title=task_title,
                task_description=task_description,
                task_status=task_status,
                task_priority=task_priority,
                task_phase=task_phase,
                checklist=checklist,
                related_tasks=related_tasks,
                conversation_history=conversation_history,
                user_message=user_message,
                due_date=due_date,
                estimate_hours=estimate_hours,
                role=role,
                acceptance_criteria=acceptance_criteria,
                artifacts=artifacts,
                integration_prompt_block=integration_prompt_block,
                mcp_tools=mcp_tools,
                mcp_tool_executor=mcp_tool_executor,
            )
            yield result
            return

        # Build system prompt (identical to run())
        checklist_block = ""
        if checklist:
            items = "\n".join(
                f"  [{i}] [{'x' if item.get('checked') else ' '}] {item.get('title', '')}"
                for i, item in enumerate(checklist)
            )
            checklist_block = f"CHECKLIST:\n{items}"

        related_block = ""
        if related_tasks:
            related_block = "RELATED TASKS:\n" + "\n".join(f"- {t}" for t in related_tasks[:8])

        due_date_block = f"Due Date: {due_date}" if due_date else ""
        estimate_block = f"Estimate: {estimate_hours}h" if estimate_hours else ""
        role_block = f"Role: {role}" if role else ""

        ac_block = ""
        if acceptance_criteria:
            ac_block = "ACCEPTANCE CRITERIA:\n" + "\n".join(f"- {ac}" for ac in acceptance_criteria)

        att_block = ""
        if artifacts:
            att_block = "EXISTING ARTIFACTS:\n" + "\n".join(f"- {a}" for a in artifacts)

        system = CHAT_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "",
            task_title=task_title,
            task_description=task_description or "",
            task_status=task_status,
            task_priority=task_priority,
            task_phase=task_phase or "Unassigned",
            due_date_block=due_date_block,
            estimate_block=estimate_block,
            role_block=role_block,
            checklist_block=checklist_block,
            acceptance_criteria_block=ac_block,
            artifacts_block=att_block,
            related_tasks_block=related_block,
        )
        if integration_prompt_block:
            system += integration_prompt_block

        messages = []
        for msg in conversation_history[-20:]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": user_message})

        # Build an actions-only tool so the model streams its text response
        # naturally and only uses the tool for optional task mutations.
        class _StreamActions(BaseModel):
            actions: list[ChatAction] = Field(
                default_factory=list,
                description="Actions to execute on the task. Empty list if just advising.",
            )

        actions_tool = {
            "name": "execute_actions",
            "description": (
                "After writing your response, optionally call this to execute "
                "actions on the task (update status, priority, checklist, etc.)"
            ),
            "input_schema": self.llm.tool_schema_for(_StreamActions),
        }

        full_text = ""
        async for item in self.llm.generate_chat_stream_with_tools(
            system=system,
            messages=messages,
            tools=[actions_tool],
            max_tokens=MAX_TOKENS_CHAT,
            temperature=TEMP_CREATIVE,
        ):
            if isinstance(item, str):
                full_text += item
                yield item
            elif isinstance(item, ChatStreamResult):
                # Extract actions from tool call (text was already streamed)
                actions = []
                for tc in item.tool_calls:
                    if tc["name"] == "execute_actions":
                        try:
                            parsed = _StreamActions.model_validate(tc["input"])
                            actions = [a.model_dump() for a in parsed.actions]
                        except Exception:
                            pass
                yield {"message": full_text, "actions": actions}


# =============================================================================
# PLOT CHAT: INTENT ROUTER
# =============================================================================

class PlotIntentRouter:
    """Fast intent classification for plot-level chat messages."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or fast_llm

    async def run(
        self,
        plot_title: str,
        total_tasks: int,
        group_names: list[str],
        user_message: str,
    ) -> PlotChatIntent:
        system = PLOT_INTENT_ROUTER_SYSTEM.format(
            plot_title=plot_title,
            total_tasks=total_tasks,
            group_names=", ".join(group_names),
        )
        result = await self.llm.generate_structured(
            system=system,
            user=user_message,
            output_model=PlotChatIntent,
            max_tokens=MAX_TOKENS_INTENT_ROUTER,
            temperature=TEMP_CLASSIFICATION,
        )
        logger.info(
            f"[IntentRouter] intent={result.intent} confidence={result.confidence:.2f} "
            f"reasoning={result.reasoning[:80]}"
        )
        return result


# =============================================================================
# PLOT CHAT: READ AGENT
# =============================================================================

class PlotReadAgent:
    """Answers questions about a plot using pre-computed context."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        statistics_block: str,
        groups_block: str,
        tasks_block: str,
        conversation_history: list[dict],
        user_message: str,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ) -> str:
        system = PLOT_READ_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            statistics_block=statistics_block,
            groups_block=groups_block,
            tasks_block=tasks_block,
        )
        messages = []
        for msg in conversation_history[-20:]:
            messages.append({
                "role": msg["role"],
                "content": msg["content"],
            })
        messages.append({"role": "user", "content": user_message})

        if mcp_tools and mcp_tool_executor:
            result = await self.llm.generate_with_tools(
                system=system,
                messages=messages,
                tools=mcp_tools,
                tool_executor=mcp_tool_executor,
                max_tokens=MAX_TOKENS_CHAT,
                temperature=TEMP_CREATIVE,
            )
        else:
            result = await self.llm.generate_chat(
                system=system,
                messages=messages,
                max_tokens=MAX_TOKENS_CHAT,
                temperature=TEMP_CREATIVE,
            )
        logger.info(f"[ReadAgent] Response generated ({len(result)} chars)")
        return result

    async def run_stream(
        self,
        plot_title: str,
        plot_description: str,
        statistics_block: str,
        groups_block: str,
        tasks_block: str,
        conversation_history: list[dict],
        user_message: str,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ):
        """Stream text deltas from the read agent.

        Falls back to non-streaming when MCP tools are present.
        """
        if mcp_tools and mcp_tool_executor:
            result = await self.run(
                plot_title=plot_title,
                plot_description=plot_description,
                statistics_block=statistics_block,
                groups_block=groups_block,
                tasks_block=tasks_block,
                conversation_history=conversation_history,
                user_message=user_message,
                mcp_tools=mcp_tools,
                mcp_tool_executor=mcp_tool_executor,
            )
            yield result
            return

        system = PLOT_READ_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            statistics_block=statistics_block,
            groups_block=groups_block,
            tasks_block=tasks_block,
        )
        messages = []
        for msg in conversation_history[-20:]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": user_message})

        async for chunk in self.llm.generate_chat_stream(
            system=system,
            messages=messages,
            max_tokens=MAX_TOKENS_CHAT,
            temperature=TEMP_CREATIVE,
        ):
            yield chunk


# =============================================================================
# PLOT CHAT: UNIFIED SURGEON
# =============================================================================

class UnifiedSurgeonAgent:
    """Single-pass surgeon: classify + assess + update in one LLM call."""

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        total_tasks: int,
        grouping_options_map: str,
        grouping_slugs: list[str],
        task_list: str,
        instruction: str,
        max_order: int,
        custom_properties_block: str = "No custom properties defined yet.",
        content_mode: bool = False,
    ) -> UnifiedSurgeonOutput:
        system = UNIFIED_SURGEON_SYSTEM.format(
            plot_title=plot_title,
            total_tasks=total_tasks,
            grouping_options_map=grouping_options_map,
            grouping_slugs=", ".join(grouping_slugs),
            task_list=task_list,
            instruction=instruction,
            max_order=max_order,
            custom_properties_block=custom_properties_block,
            task_title_rules=get_task_title_rules(content_mode),
        )
        result = await self.llm.generate_structured(
            system=system,
            user=f"Apply change: {instruction}",
            output_model=UnifiedSurgeonOutput,
            max_tokens=MAX_TOKENS_SURGEON,
            temperature=TEMP_MODIFICATION,
        )
        logger.info(
            f"[UnifiedSurgeon] change_type={result.change_type} "
            f"removed={len(result.removed_titles)} modified={len(result.modified_tasks)} "
            f"new={len(result.new_tasks)}"
        )
        return result


# =============================================================================
# PROGRESS AGENT
# =============================================================================

class ProgressAgent:
    """Analyzes plot progress and generates actionable insights.

    Surfaces overdue tasks, bottlenecks, risks, and proactive suggestions.
    """

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        start_date: str,
        target_date: str,
        today: str,
        phases_block: str,
        tasks_block: str,
        statistics_block: str,
        memory_context: str = "",
    ) -> ProgressReport:
        system = PROGRESS_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            start_date=start_date or "Not set",
            target_date=target_date or "Not set",
            today=today,
            groups_block=phases_block,
            tasks_block=tasks_block,
            statistics_block=statistics_block,
            memory_context=memory_context,
        )
        result = await self.llm.generate_structured(
            system=system,
            user="Generate a progress report for this plot.",
            output_model=ProgressReport,
            max_tokens=MAX_TOKENS_PROGRESS,
            temperature=TEMP_CLASSIFICATION,
        )
        logger.info(
            f"[ProgressAgent] health={result.health_label} score={result.health_score} "
            f"insights={len(result.insights)}"
        )
        return result


# =============================================================================
# RESEARCH AGENT
# =============================================================================

class ResearchAgent:
    """Researches and enriches vague tasks with detailed subtasks and recommendations.

    Can use MCP tools to fetch external context when available.
    """

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        task_phase: str,
        task_priority: str,
        related_tasks: list[str],
        memory_context: str = "",
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
        content_mode: bool = False,
    ) -> ResearchResult:
        related_block = ""
        if related_tasks:
            related_block = "RELATED TASKS IN PLOT:\n" + "\n".join(
                f"- {t}" for t in related_tasks[:15]
            )

        system = RESEARCH_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            task_title=task_title,
            task_description=task_description or "No description provided",
            task_phase=task_phase or "Unassigned",
            task_priority=task_priority or "none",
            related_tasks_block=related_block,
            memory_context=memory_context,
            task_title_rules=get_task_title_rules(content_mode),
        )

        user_msg = f"Research and break down this task: {task_title}"

        if mcp_tools and mcp_tool_executor:
            result = await self.llm.generate_structured_with_tools(
                system=system,
                messages=[{"role": "user", "content": user_msg}],
                output_model=ResearchResult,
                tools=mcp_tools,
                tool_executor=mcp_tool_executor,
                max_tokens=MAX_TOKENS_RESEARCH,
                temperature=TEMP_DETAILS,
            )
        else:
            result = await self.llm.generate_structured(
                system=system,
                user=user_msg,
                output_model=ResearchResult,
                max_tokens=MAX_TOKENS_RESEARCH,
                temperature=TEMP_DETAILS,
            )

        logger.info(
            f"[ResearchAgent] subtasks={len(result.subtasks)} "
            f"total_hours={result.estimated_total_hours} "
            f"recommendations={len(result.recommendations)}"
        )
        return result


# =============================================================================
# REVIEW AGENT
# =============================================================================

class ReviewAgent:
    """Reviews artifacts and tasks for quality, completeness, and accuracy.

    Domain-aware quality assessment.
    """

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        artifact_title: str,
        artifact_type: str,
        artifact_content: str,
        acceptance_criteria: list[str] | None = None,
        memory_context: str = "",
    ) -> ReviewResult:
        ac_block = ""
        if acceptance_criteria:
            ac_block = "ACCEPTANCE CRITERIA:\n" + "\n".join(
                f"- {ac}" for ac in acceptance_criteria
            )

        system = REVIEW_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            task_title=task_title,
            task_description=task_description or "No description",
            artifact_title=artifact_title,
            artifact_type=artifact_type,
            artifact_content=artifact_content,
            acceptance_criteria_block=ac_block,
            memory_context=memory_context,
        )

        result = await self.llm.generate_structured(
            system=system,
            user=f"Review this {artifact_type}: {artifact_title}",
            output_model=ReviewResult,
            max_tokens=MAX_TOKENS_REVIEW,
            temperature=TEMP_CLASSIFICATION,
        )

        logger.info(
            f"[ReviewAgent] score={result.score} verdict={result.verdict} "
            f"issues={len(result.issues)} strengths={len(result.strengths)}"
        )
        return result


# =============================================================================
# COMMUNICATION AGENT
# =============================================================================

class CommunicationAgent:
    """Drafts professional communications based on plot state.

    Supports status updates, stakeholder reports, handoffs, meeting agendas, and summaries.
    """

    def __init__(self, client: LLMClient | None = None):
        self.llm = client or llm

    async def run(
        self,
        plot_title: str,
        plot_description: str,
        statistics_block: str,
        groups_block: str,
        tasks_block: str,
        recent_activity_block: str,
        comm_type: str,
        audience: str = "stakeholders",
        instructions: str = "",
        memory_context: str = "",
    ) -> CommunicationOutput:
        system = COMMUNICATION_SYSTEM.format(
            plot_title=plot_title,
            plot_description=plot_description or "No description",
            statistics_block=statistics_block,
            groups_block=groups_block,
            tasks_block=tasks_block,
            recent_activity_block=recent_activity_block or "No recent activity",
            comm_type=comm_type,
            audience=audience,
            instructions=instructions or "None",
            memory_context=memory_context,
        )

        result = await self.llm.generate_structured(
            system=system,
            user=f"Draft a {comm_type} for {audience}.",
            output_model=CommunicationOutput,
            max_tokens=MAX_TOKENS_COMMUNICATION,
            temperature=TEMP_CREATIVE,
        )

        logger.info(
            f"[CommunicationAgent] type={result.type} audience={result.audience} "
            f"key_points={len(result.key_points)}"
        )
        return result


# =============================================================================
# SKILL TARGET RESOLVER (no LLM — pure fuzzy matching via rapidfuzz)
# =============================================================================

class SkillTargetResolver:
    """Fuzzy string matching to resolve target_hint against task/artifact titles.

    Uses rapidfuzz.fuzz.WRatio which automatically selects the best strategy:
    - Simple ratio for similar-length strings
    - Partial ratio for substring-like inputs (user typed a fragment)
    - Token sort/set ratio for reordered or extra words
    All weighted by length ratios.

    Handles typos, partial input, and word reordering — no LLM calls needed.
    Sub-millisecond for up to ~50 items (C++ backend).
    """

    CONFIDENCE_THRESHOLD = 65.0  # rapidfuzz scores 0-100

    @classmethod
    def resolve_task(cls, hint: str, tasks: list) -> tuple | None:
        """Resolve a hint against task titles.

        Args:
            hint: User's task name fragment (e.g. "design system", "API integration")
            tasks: List of Task objects with .title attribute

        Returns:
            (task, confidence) or None if no match above threshold
        """
        if not hint or not tasks:
            return None

        titles = [t.title for t in tasks]
        result = process.extractOne(
            hint, titles,
            scorer=fuzz.WRatio,
            score_cutoff=cls.CONFIDENCE_THRESHOLD,
        )
        if result is None:
            return None

        _, score, idx = result
        return (tasks[idx], score / 100.0)  # normalize to 0.0-1.0

    @classmethod
    def resolve_artifact(cls, hint: str, artifacts: list) -> tuple | None:
        """Resolve a hint against artifact titles.

        Args:
            hint: User's artifact name fragment (e.g. "vendor comparison")
            artifacts: List of Artifact objects with .title attribute

        Returns:
            (artifact, confidence) or None if no match above threshold
        """
        if not hint or not artifacts:
            return None

        titles = [a.title for a in artifacts]
        result = process.extractOne(
            hint, titles,
            scorer=fuzz.WRatio,
            score_cutoff=cls.CONFIDENCE_THRESHOLD,
        )
        if result is None:
            return None

        _, score, idx = result
        return (artifacts[idx], score / 100.0)  # normalize to 0.0-1.0
