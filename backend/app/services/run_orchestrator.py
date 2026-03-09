"""
Run Orchestrator
==================
Plans runs, manages the execution loop with dependency-aware dispatch,
and handles review (approve/reject) actions.
"""

import asyncio
import json
import logging
import time
import uuid
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models.base import utcnow
from app.models.plot import Plot
from app.models.task import Task, TaskDependency
from app.models.artifact import Artifact
from app.models.generation_job import GenerationJob
from app.models.plot_run import PlotRun, RunStep
from app.models.property_value import PropertyValue
from app.models.select_option import SelectOption

from app.ai.client import fast_llm
from app.bgtasks.artifacts import classify_error, build_shared_context
from app.bgtasks.runs import RunBgTask, register_run_task
from app.services.agent_dispatcher import dispatch_step

logger = logging.getLogger("app.services.run_orchestrator")


# =============================================================================
# PLANNING
# =============================================================================


async def plan_run(
    db: AsyncSession,
    plot_id: UUID,
    user_id: UUID,
    *,
    max_concurrency: int = 5,
    auto_approve: bool = False,
    task_ids: list[UUID] | None = None,
) -> PlotRun:
    """Analyze plot tasks and create a PlotRun with RunStep rows.

    For tasks with artifact_hints, uses hints directly.
    For tasks without hints, calls fast LLM to classify needed artifacts.
    """
    # Load tasks
    query = select(Task).where(Task.plot_id == plot_id)
    if task_ids:
        query = query.where(Task.id.in_(task_ids))
    result = await db.execute(query)
    tasks_list = result.scalars().all()

    if not tasks_list:
        raise ValueError("No tasks found for this plot")

    # Build set of already-generated artifacts: (task_id, title)
    # This prevents creating steps for artifacts that already exist
    # (from the Generate flow, individual generation, or a prior run).
    all_task_ids_for_check = [t.id for t in tasks_list]
    if all_task_ids_for_check:
        existing_result = await db.execute(
            select(Artifact.task_id, Artifact.title).where(
                Artifact.task_id.in_(all_task_ids_for_check),
                Artifact.is_generated == True,  # noqa: E712  — only real artifacts, not placeholders
            )
        )
        existing_artifacts: set[tuple[UUID, str]] = {
            (row.task_id, row.title) for row in existing_result.all()
        }
    else:
        existing_artifacts = set()

    # Create the run
    run = PlotRun(
        id=uuid.uuid4(),
        plot_id=plot_id,
        created_by_id=user_id,
        status="planning",
        max_concurrency=max_concurrency,
        auto_approve=auto_approve,
        state_log=[{"ts": utcnow().isoformat(), "to": "planning", "reason": "user_initiated"}],
    )
    db.add(run)

    # Load plot for context
    plot = await db.get(Plot, plot_id)
    plot_title = plot.name if plot else "Unknown"
    plot_description = plot.description if plot else ""

    # Build step list from artifact hints or LLM classification
    task_artifact_map: dict[UUID, list[dict]] = {}  # task_id -> [{type, title}]

    tasks_needing_classification: list[Task] = []
    for t in tasks_list:
        suggestions = t.ai_suggestions or {}
        hints = suggestions.get("artifact_hints", [])
        if isinstance(hints, list) and hints:
            valid_hints = [
                {"type": h["type"], "title": h["title"]}
                for h in hints
                if isinstance(h, dict) and h.get("type") and h.get("title")
            ]
            if valid_hints:
                task_artifact_map[t.id] = valid_hints
                continue
        tasks_needing_classification.append(t)

    # Classify tasks without hints (batch for efficiency)
    if tasks_needing_classification:
        classifications = await asyncio.gather(
            *[
                _classify_task_artifacts(t, plot_title)
                for t in tasks_needing_classification
            ],
            return_exceptions=True,
        )
        for t, result in zip(tasks_needing_classification, classifications):
            if isinstance(result, list) and result:
                task_artifact_map[t.id] = result
            elif isinstance(result, Exception):
                logger.warning(f"[run={run.id}] Classification failed for task {t.id}: {result}")

    # Load task dependencies for step-level dependency mapping
    all_task_ids = [t.id for t in tasks_list]
    dep_result = await db.execute(
        select(TaskDependency).where(
            TaskDependency.task_id.in_(all_task_ids),
            TaskDependency.depends_on_id.in_(all_task_ids),
        )
    )
    task_deps = dep_result.scalars().all()

    # task_id -> set of task_ids it depends on
    task_dep_map: dict[UUID, set[UUID]] = {}
    for dep in task_deps:
        task_dep_map.setdefault(dep.task_id, set()).add(dep.depends_on_id)

    # Create RunStep rows — skip artifacts that already exist
    # First pass: create steps and track task_id -> [step_ids]
    task_step_map: dict[UUID, list[UUID]] = {}  # task_id -> [step_id, ...]
    steps: list[RunStep] = []
    skipped_count = 0

    for t in tasks_list:
        artifacts = task_artifact_map.get(t.id, [])
        for art_spec in artifacts:
            # Skip if an artifact with this title already exists on the task
            if (t.id, art_spec["title"]) in existing_artifacts:
                skipped_count += 1
                continue

            step_id = uuid.uuid4()
            suggestions = t.ai_suggestions or {}
            step = RunStep(
                id=step_id,
                run_id=run.id,
                task_id=t.id,
                artifact_type=art_spec["type"],
                artifact_title=art_spec["title"],
                agent_role=suggestions.get("role", ""),
                status="pending",
                depends_on_step_ids=[],  # set in second pass
            )
            steps.append(step)
            task_step_map.setdefault(t.id, []).append(step_id)

    # Second pass: map task-level deps to step-level deps
    for step in steps:
        dep_task_ids = task_dep_map.get(step.task_id, set())
        dep_step_ids = []
        for dep_tid in dep_task_ids:
            dep_step_ids.extend(str(sid) for sid in task_step_map.get(dep_tid, []))
        step.depends_on_step_ids = dep_step_ids
        db.add(step)

    # Update run with totals and plan snapshot
    run.total_steps = len(steps)
    run.status = "pending"
    run.run_plan = {
        "tasks": [
            {
                "task_id": str(t.id),
                "title": t.title,
                "artifacts": task_artifact_map.get(t.id, []),
            }
            for t in tasks_list
            if t.id in task_artifact_map
        ],
        "dependency_edges": [
            {"from": str(d.depends_on_id), "to": str(d.task_id)}
            for d in task_deps
        ],
        "skipped_already_generated": skipped_count,
    }
    run.state_log = [
        *run.state_log,
        {"ts": utcnow().isoformat(), "to": "pending", "reason": "planning_complete",
         "total_steps": len(steps), "skipped": skipped_count},
    ]

    await db.commit()
    await db.refresh(run)

    logger.info(f"[run={run.id}] Planned {len(steps)} steps for plot {plot_id}")
    return run


async def _classify_task_artifacts(task: Task, plot_title: str) -> list[dict]:
    """Use fast LLM to determine what artifacts a task needs."""
    try:
        response = await fast_llm.generate(
            system=(
                "You decide what artifacts a project task needs.\n"
                "Available types: spreadsheet, document, checklist, email, code, visual\n"
                "Return ONLY a JSON array: [{\"type\": \"...\", \"title\": \"...\"}]\n"
                "Max 3 artifacts per task. Return [] if the task needs no artifacts.\n"
                "Be specific with titles — they should describe the actual artifact."
            ),
            user=(
                f"Project: \"{plot_title}\"\n"
                f"Task: \"{task.title}\"\n"
                f"Description: {task.description or 'None'}"
            ),
            max_tokens=300,
            temperature=0.3,
        )
        parsed = json.loads(response.strip())
        if isinstance(parsed, list):
            return [
                {"type": item["type"], "title": item["title"]}
                for item in parsed
                if isinstance(item, dict) and item.get("type") and item.get("title")
            ][:3]
    except Exception as e:
        logger.warning(f"Task classification failed for '{task.title}': {e}")
    return []


# =============================================================================
# EXECUTION
# =============================================================================


async def start_run(db: AsyncSession, run_id: UUID, user_id: UUID) -> PlotRun:
    """Launch the background execution loop for a planned run."""
    run = await db.get(PlotRun, run_id)
    if not run:
        raise ValueError("Run not found")
    if run.status not in ("pending", "paused"):
        raise ValueError(f"Cannot start run in status '{run.status}'")

    # Create a GenerationJob so the run appears in the generation sidebar
    existing_job_id = (run.run_plan or {}).get("generation_job_id")
    if not existing_job_id and run.total_steps > 0:
        job = GenerationJob(
            id=uuid.uuid4(),
            plot_id=run.plot_id,
            created_by_id=user_id,
            status="running",
            total_artifacts=run.total_steps,
            started_at=utcnow(),
        )
        db.add(job)
        run.run_plan = {**(run.run_plan or {}), "generation_job_id": str(job.id)}

    run.status = "running"
    run.started_at = run.started_at or utcnow()
    run.last_heartbeat_at = utcnow()
    run.state_log = [
        *(run.state_log or []),
        {"ts": utcnow().isoformat(), "to": "running", "reason": "user_started"},
    ]
    await db.commit()

    # Create background task
    bg_task = RunBgTask(run_id=str(run_id))
    register_run_task(bg_task)

    bg_task._asyncio_task = asyncio.create_task(
        _run_loop(bg_task, run_id, user_id)
    )

    return run


async def cancel_run(db: AsyncSession, run_id: UUID) -> PlotRun:
    """Request cancellation of a running/paused run."""
    run = await db.get(PlotRun, run_id)
    if not run:
        raise ValueError("Run not found")
    if run.status in ("completed", "cancelled", "failed"):
        raise ValueError(f"Cannot cancel run in status '{run.status}'")

    run.cancel_requested = True
    if run.status == "paused":
        # Immediately finalize paused runs
        run.status = "cancelled"
        run.finished_at = utcnow()
        run.state_log = [
            *(run.state_log or []),
            {"ts": utcnow().isoformat(), "to": "cancelled", "reason": "user_request"},
        ]
        # Cancel pending steps
        await db.execute(
            update(RunStep)
            .where(RunStep.run_id == run_id, RunStep.status == "pending")
            .values(status="cancelled")
        )
        # Cancel associated generation job
        gen_job_id = (run.run_plan or {}).get("generation_job_id")
        if gen_job_id:
            await db.execute(
                update(GenerationJob)
                .where(GenerationJob.id == UUID(gen_job_id))
                .values(status="cancelled", cancel_requested=True, finished_at=utcnow())
            )
    await db.commit()
    return run


async def resume_run(db: AsyncSession, run_id: UUID, user_id: UUID) -> PlotRun:
    """Resume a paused run after review actions."""
    run = await db.get(PlotRun, run_id)
    if not run:
        raise ValueError("Run not found")
    if run.status != "paused":
        raise ValueError(f"Cannot resume run in status '{run.status}'")

    run.status = "running"
    run.last_heartbeat_at = utcnow()
    run.state_log = [
        *(run.state_log or []),
        {"ts": utcnow().isoformat(), "to": "running", "reason": "review_complete"},
    ]
    await db.commit()

    bg_task = RunBgTask(run_id=str(run_id))
    register_run_task(bg_task)
    bg_task._asyncio_task = asyncio.create_task(
        _run_loop(bg_task, run_id, user_id)
    )

    return run


# =============================================================================
# REVIEW ACTIONS
# =============================================================================


async def approve_step(db: AsyncSession, step_id: UUID, user_id: UUID) -> RunStep:
    """Approve a completed step's artifact."""
    result = await db.execute(
        update(RunStep)
        .where(
            RunStep.id == step_id,
            RunStep.review_status == "pending_review",
        )
        .values(
            review_status="approved",
            reviewed_at=utcnow(),
            reviewed_by_id=user_id,
        )
        .returning(RunStep.run_id)
    )
    row = result.first()
    if not row:
        raise ValueError("Step not in reviewable state")

    run_id = row[0]
    await db.commit()

    # Check if we should auto-resume
    await _maybe_auto_resume(db, run_id, user_id)

    step = await db.get(RunStep, step_id)
    return step


async def reject_step(db: AsyncSession, step_id: UUID, user_id: UUID, feedback: str) -> RunStep:
    """Reject a step and re-queue it with feedback for re-generation."""
    step = await db.get(RunStep, step_id)
    if not step:
        raise ValueError("Step not found")
    if step.review_status != "pending_review":
        raise ValueError("Step not in reviewable state")

    if step.attempt_number >= step.max_attempts:
        # Max attempts reached — mark as failed
        step.status = "failed"
        step.review_status = "rejected"
        step.review_feedback = feedback
        step.reviewed_at = utcnow()
        step.reviewed_by_id = user_id
        step.error = "max_review_attempts_exceeded"
        step.error_code = "max_review_attempts"
        await db.commit()

        await _maybe_auto_resume(db, step.run_id, user_id)
        return step

    # Re-queue for re-generation
    step.status = "pending"
    step.review_status = "rejected"
    step.review_feedback = feedback
    step.reviewed_at = utcnow()
    step.reviewed_by_id = user_id
    step.attempt_number += 1
    step.artifact_id = None  # Clear old artifact link
    step.error = None
    step.error_code = None
    step.started_at = None
    step.finished_at = None
    await db.commit()

    # Check if we should auto-resume
    await _maybe_auto_resume(db, step.run_id, user_id)
    return step


async def approve_all_pending(db: AsyncSession, run_id: UUID, user_id: UUID) -> int:
    """Batch-approve all pending_review steps for a run."""
    result = await db.execute(
        update(RunStep)
        .where(
            RunStep.run_id == run_id,
            RunStep.review_status == "pending_review",
        )
        .values(
            review_status="approved",
            reviewed_at=utcnow(),
            reviewed_by_id=user_id,
        )
    )
    count = result.rowcount
    await db.commit()

    if count > 0:
        await _maybe_auto_resume(db, run_id, user_id)

    return count


async def retry_step(db: AsyncSession, step_id: UUID, user_id: UUID) -> RunStep:
    """Retry a failed step."""
    step = await db.get(RunStep, step_id)
    if not step:
        raise ValueError("Step not found")
    if step.status != "failed":
        raise ValueError("Can only retry failed steps")

    step.status = "pending"
    step.attempt_number += 1
    step.error = None
    step.error_code = None
    step.started_at = None
    step.finished_at = None
    step.artifact_id = None
    step.review_status = None
    step.review_feedback = None
    await db.commit()

    await _maybe_auto_resume(db, step.run_id, user_id)
    return step


async def _maybe_auto_resume(db: AsyncSession, run_id: UUID, user_id: UUID):
    """If the run is paused and there are now ready steps, auto-resume."""
    run = await db.get(PlotRun, run_id)
    if not run or run.status != "paused":
        return

    # Check if there are steps that can now proceed
    ready = await _find_ready_steps(db, run_id)
    if ready:
        await resume_run(db, run_id, user_id)


async def _find_ready_steps(db: AsyncSession, run_id: UUID) -> list[RunStep]:
    """Find steps that are pending and have all dependencies satisfied."""
    result = await db.execute(
        select(RunStep).where(RunStep.run_id == run_id, RunStep.status == "pending")
    )
    pending_steps = result.scalars().all()

    # Get all completed+approved step IDs
    completed_result = await db.execute(
        select(RunStep.id).where(
            RunStep.run_id == run_id,
            RunStep.status == "completed",
            RunStep.review_status == "approved",
        )
    )
    approved_ids = {str(row[0]) for row in completed_result.all()}

    # Also include auto-approved steps (when auto_approve is enabled)
    run = await db.get(PlotRun, run_id)
    if run and run.auto_approve:
        completed_no_review = await db.execute(
            select(RunStep.id).where(
                RunStep.run_id == run_id,
                RunStep.status == "completed",
            )
        )
        approved_ids.update(str(row[0]) for row in completed_no_review.all())

    ready = []
    for step in pending_steps:
        deps = step.depends_on_step_ids or []
        if all(dep_id in approved_ids for dep_id in deps):
            ready.append(step)

    return ready


# =============================================================================
# EXECUTION LOOP
# =============================================================================


async def _run_loop(bg_task: RunBgTask, run_id: UUID, user_id: UUID):
    """Main execution loop — dispatches ready steps with dependency awareness."""
    heartbeat_task = asyncio.create_task(_heartbeat(run_id))
    gen_job_id: UUID | None = None

    try:
        async with async_session_maker() as db:
            run = await db.get(PlotRun, run_id)
            if not run:
                bg_task.emit({"type": "error", "data": {"message": "Run not found"}})
                return

            # Load plot context
            plot = await db.get(Plot, run.plot_id)
            plot_title = plot.name if plot else "Unknown"
            plot_description = plot.description if plot else ""
            plot_id_str = str(run.plot_id)

            # Load all tasks for context building
            result = await db.execute(
                select(Task).where(Task.plot_id == run.plot_id)
            )
            tasks_list = result.scalars().all()
            task_map = {t.id: t for t in tasks_list}

            # Build shared context (same as batch artifact generation)
            base_shared_context = ""
            if run.total_steps > 3:
                base_shared_context = await build_shared_context(
                    plot_title, plot_description, tasks_list,
                )

            # Load grouping info for neighbor context
            group_label_map, task_group_map = await _load_grouping_context(db, plot, tasks_list)

            # Build per-task context
            tasks_by_group: dict[UUID | None, list[Task]] = {}
            for t in tasks_list:
                group_id = task_group_map.get(t.id)
                tasks_by_group.setdefault(group_id, []).append(t)

            task_context: dict[UUID, dict] = {}
            for t in tasks_list:
                group_id = task_group_map.get(t.id)
                group_name = group_label_map.get(group_id, "") if group_id else ""
                siblings = tasks_by_group.get(group_id, [])
                neighbor_titles = [
                    f"[{group_name}] {n.title}" if group_name else n.title
                    for n in siblings[:11] if n.id != t.id
                ][:10]
                suggestions = t.ai_suggestions or {}
                task_context[t.id] = {
                    "task_title": t.title,
                    "task_description": t.description or "",
                    "acceptance_criteria": suggestions.get("acceptance_criteria", []),
                    "neighbor_titles": neighbor_titles,
                    "role": suggestions.get("role", ""),
                }

            # Extract generation job ID for progress tracking
            gen_job_id_str = (run.run_plan or {}).get("generation_job_id")
            gen_job_id = UUID(gen_job_id_str) if gen_job_id_str else None

        bg_task.emit({
            "type": "run_started",
            "data": {"run_id": str(run_id), "total_steps": run.total_steps},
        })

        sem = asyncio.Semaphore(run.max_concurrency)
        active_tasks: set[asyncio.Task] = set()

        while True:
            # Check cancellation
            if await _is_cancelled(run_id):
                await _finalize_cancelled(run_id, bg_task, gen_job_id)
                return

            # Find ready steps
            async with async_session_maker() as db:
                ready_steps = await _find_ready_steps(db, run_id)

            if not ready_steps and not active_tasks:
                # No ready steps and nothing in flight — check state
                async with async_session_maker() as db:
                    run = await db.get(PlotRun, run_id)
                    all_steps = await db.execute(
                        select(RunStep).where(RunStep.run_id == run_id)
                    )
                    steps = all_steps.scalars().all()

                pending_review = [s for s in steps if s.review_status == "pending_review"]
                pending_exec = [s for s in steps if s.status == "pending"]
                running = [s for s in steps if s.status == "running"]

                if running:
                    # Wait for running steps to complete
                    await asyncio.sleep(0.5)
                    continue

                if pending_review and not pending_exec:
                    # Waiting for reviews — pause
                    async with async_session_maker() as db:
                        await db.execute(
                            update(PlotRun)
                            .where(PlotRun.id == run_id)
                            .values(
                                status="paused",
                                updated_at=utcnow(),
                                state_log=PlotRun.state_log + [
                                    {"ts": utcnow().isoformat(), "to": "paused",
                                     "reason": "awaiting_review",
                                     "pending_count": len(pending_review)}
                                ],
                            )
                        )
                        await db.commit()
                    bg_task.emit({
                        "type": "run_paused",
                        "data": {"reason": "awaiting_review", "pending_count": len(pending_review)},
                    })
                    break  # Exit loop — will be resumed via resume_run()

                if not pending_exec and not pending_review:
                    # All done
                    await _finalize_completed(run_id, bg_task, gen_job_id)
                    return

                # Some steps are pending but blocked by deps — wait
                await asyncio.sleep(0.5)
                continue

            # Read current auto_approve flag (may be toggled mid-run)
            async with async_session_maker() as db:
                current_auto_approve = (
                    await db.execute(
                        select(PlotRun.auto_approve).where(PlotRun.id == run_id)
                    )
                ).scalar() or False

            # Dispatch ready steps
            for step in ready_steps:
                if await _is_cancelled(run_id):
                    await _finalize_cancelled(run_id, bg_task, gen_job_id)
                    return

                async def _dispatch_one(s: RunStep, auto_approve: bool = current_auto_approve):
                    async with sem:
                        await _execute_step(
                            s, run_id, user_id, bg_task,
                            plot_id_str=plot_id_str,
                            plot_title=plot_title,
                            plot_description=plot_description,
                            task_context=task_context,
                            auto_approve=auto_approve,
                            generation_job_id=gen_job_id,
                        )

                t = asyncio.create_task(_dispatch_one(step))
                active_tasks.add(t)
                t.add_done_callback(active_tasks.discard)

            # Wait a bit before re-checking
            await asyncio.sleep(0.5)

    except Exception as e:
        logger.error(f"[run={run_id}] Run loop failed: {e}", exc_info=True)
        async with async_session_maker() as db:
            await db.execute(
                update(PlotRun)
                .where(PlotRun.id == run_id)
                .values(
                    status="failed",
                    error=str(e)[:500],
                    finished_at=utcnow(),
                    updated_at=utcnow(),
                    state_log=PlotRun.state_log + [
                        {"ts": utcnow().isoformat(), "to": "failed", "reason": str(e)[:200]}
                    ],
                )
            )
            if gen_job_id:
                await db.execute(
                    update(GenerationJob)
                    .where(GenerationJob.id == gen_job_id)
                    .values(status="failed", finished_at=utcnow())
                )
            await db.commit()
        bg_task.emit({"type": "error", "data": {"message": str(e)}})
    finally:
        _clear_cancel_cache(run_id)
        heartbeat_task.cancel()
        try:
            await heartbeat_task
        except asyncio.CancelledError:
            pass
        bg_task.done = True
        bg_task._done_at = time.monotonic()


async def _execute_step(
    step: RunStep,
    run_id: UUID,
    user_id: UUID,
    bg_task: RunBgTask,
    *,
    plot_id_str: str,
    plot_title: str,
    plot_description: str,
    task_context: dict[UUID, dict],
    auto_approve: bool,
    generation_job_id: UUID | None = None,
):
    """Execute a single step: claim it, dispatch, handle result."""
    step_id = step.id

    # Atomically claim the step (prevent double-dispatch)
    async with async_session_maker() as db:
        result = await db.execute(
            update(RunStep)
            .where(RunStep.id == step_id, RunStep.status == "pending")
            .values(status="running", started_at=utcnow(), updated_at=utcnow())
        )
        if result.rowcount == 0:
            return  # Already claimed
        await db.commit()

    # Pre-dispatch guard: check if the artifact already exists
    # (could have been generated by the batch Generate flow in the meantime)
    async with async_session_maker() as db:
        existing = await db.execute(
            select(Artifact.id).where(
                Artifact.task_id == step.task_id,
                Artifact.title == step.artifact_title,
                Artifact.is_generated == True,  # noqa: E712
            )
        )
        existing_artifact = existing.scalar_one_or_none()
        if existing_artifact:
            # Artifact already exists — mark step as completed, skip generation
            review = "approved" if auto_approve else "pending_review"
            await db.execute(
                update(RunStep)
                .where(RunStep.id == step_id)
                .values(
                    status="completed",
                    artifact_id=existing_artifact,
                    finished_at=utcnow(),
                    review_status=review,
                    updated_at=utcnow(),
                )
            )
            await db.execute(
                update(PlotRun)
                .where(PlotRun.id == run_id)
                .values(completed_steps=PlotRun.completed_steps + 1, updated_at=utcnow())
            )
            if generation_job_id:
                await db.execute(
                    update(GenerationJob)
                    .where(GenerationJob.id == generation_job_id)
                    .values(completed_artifacts=GenerationJob.completed_artifacts + 1)
                )
            await db.commit()
            bg_task.emit({
                "type": "step_completed",
                "data": {
                    "step_id": str(step_id),
                    "task_id": str(step.task_id),
                    "artifact_id": str(existing_artifact),
                    "artifact_title": step.artifact_title,
                    "artifact_type": step.artifact_type,
                    "review_status": review,
                    "already_existed": True,
                },
            })
            return

    bg_task.emit({
        "type": "step_started",
        "data": {
            "step_id": str(step_id),
            "task_id": str(step.task_id),
            "artifact_type": step.artifact_type,
            "artifact_title": step.artifact_title,
        },
    })

    # Load current shared context from the run
    async with async_session_maker() as db:
        run = await db.get(PlotRun, run_id)
        shared_entries = run.shared_context or [] if run else []

    ctx = task_context.get(step.task_id, {})
    start_time = time.monotonic()

    try:
        artifact = await asyncio.wait_for(
            dispatch_step(
                step,
                task_title=ctx.get("task_title", ""),
                task_description=ctx.get("task_description", ""),
                acceptance_criteria=ctx.get("acceptance_criteria", []),
                neighbor_titles=ctx.get("neighbor_titles", []),
                role=ctx.get("role", ""),
                plot_id=plot_id_str,
                plot_title=plot_title,
                plot_description=plot_description,
                shared_context_entries=shared_entries,
                review_feedback=step.review_feedback if step.attempt_number > 1 else None,
                user_id=user_id,
            ),
            timeout=120.0,
        )

        elapsed = time.monotonic() - start_time
        logger.info(f"[run={run_id}][step={step_id}] Completed in {elapsed:.1f}s")

        # Extract summary for shared context
        summary = await _extract_context_summary(artifact, step)

        # Update step + run atomically
        review = "approved" if auto_approve else "pending_review"
        async with async_session_maker() as db:
            await db.execute(
                update(RunStep)
                .where(RunStep.id == step_id)
                .values(
                    status="completed",
                    artifact_id=artifact.id,
                    finished_at=utcnow(),
                    review_status=review,
                    context_snapshot_length=len(shared_entries),
                    updated_at=utcnow(),
                )
            )
            # Atomic shared_context append
            from sqlalchemy import cast
            from sqlalchemy.dialects.postgresql import JSONB as PG_JSONB
            new_entry = {
                "step_id": str(step_id),
                "task_title": ctx.get("task_title", ""),
                "artifact_type": step.artifact_type,
                "artifact_title": step.artifact_title,
                "summary": summary,
                "completed_at": utcnow().isoformat(),
            }
            await db.execute(
                update(PlotRun)
                .where(PlotRun.id == run_id)
                .values(
                    shared_context=PlotRun.shared_context + cast([new_entry], PG_JSONB),
                    completed_steps=PlotRun.completed_steps + 1,
                    last_heartbeat_at=utcnow(),
                    updated_at=utcnow(),
                )
            )
            if generation_job_id:
                await db.execute(
                    update(GenerationJob)
                    .where(GenerationJob.id == generation_job_id)
                    .values(completed_artifacts=GenerationJob.completed_artifacts + 1)
                )
            await db.commit()

        bg_task.emit({
            "type": "step_completed",
            "data": {
                "step_id": str(step_id),
                "task_id": str(step.task_id),
                "artifact_id": str(artifact.id),
                "artifact_title": step.artifact_title,
                "artifact_type": step.artifact_type,
                "review_status": review,
                "attempt_number": step.attempt_number,
            },
        })

    except asyncio.TimeoutError:
        await _handle_step_failure(
            step_id, run_id, bg_task, step,
            error="Agent timed out after 120 seconds",
            error_code="agent_timeout",
            generation_job_id=generation_job_id,
        )
    except Exception as e:
        error_code = classify_error(e)
        await _handle_step_failure(
            step_id, run_id, bg_task, step,
            error=str(e)[:500],
            error_code=error_code,
            generation_job_id=generation_job_id,
        )


async def _handle_step_failure(
    step_id: UUID,
    run_id: UUID,
    bg_task: RunBgTask,
    step: RunStep,
    *,
    error: str,
    error_code: str,
    generation_job_id: UUID | None = None,
):
    """Handle a failed step — auto-retry transient errors or mark failed."""
    logger.error(f"[run={run_id}][step={step_id}] Failed ({error_code}): {error}")

    auto_retry = (
        error_code in ("llm_timeout", "llm_rate_limit")
        and step.attempt_number < step.max_attempts
    )

    async with async_session_maker() as db:
        if auto_retry:
            await db.execute(
                update(RunStep)
                .where(RunStep.id == step_id)
                .values(
                    status="pending",
                    attempt_number=RunStep.attempt_number + 1,
                    error=error,
                    error_code=error_code,
                    finished_at=utcnow(),
                    updated_at=utcnow(),
                )
            )
        else:
            await db.execute(
                update(RunStep)
                .where(RunStep.id == step_id)
                .values(
                    status="failed",
                    error=error,
                    error_code=error_code,
                    finished_at=utcnow(),
                    updated_at=utcnow(),
                )
            )
            await db.execute(
                update(PlotRun)
                .where(PlotRun.id == run_id)
                .values(failed_steps=PlotRun.failed_steps + 1, updated_at=utcnow())
            )
            if generation_job_id:
                await db.execute(
                    update(GenerationJob)
                    .where(GenerationJob.id == generation_job_id)
                    .values(failed_artifacts=GenerationJob.failed_artifacts + 1)
                )
        await db.commit()

    bg_task.emit({
        "type": "step_failed",
        "data": {
            "step_id": str(step_id),
            "task_id": str(step.task_id),
            "artifact_title": step.artifact_title,
            "error": error,
            "error_code": error_code,
            "will_retry": auto_retry,
        },
    })

    # Check failure threshold: >50% failed -> pause the run
    async with async_session_maker() as db:
        run = await db.get(PlotRun, run_id)
        if run and run.total_steps > 0:
            if run.failed_steps > run.total_steps / 2:
                run.status = "failed"
                run.error = f"Too many step failures ({run.failed_steps}/{run.total_steps})"
                run.finished_at = utcnow()
                run.state_log = [
                    *(run.state_log or []),
                    {"ts": utcnow().isoformat(), "to": "failed", "reason": "failure_threshold"},
                ]
                await db.commit()


async def _extract_context_summary(artifact: Artifact, step: RunStep) -> str:
    """Extract a 2-3 sentence summary of a completed artifact for shared context."""
    try:
        content = artifact.content
        # Build a short text representation for the LLM
        if isinstance(content, dict):
            content_str = json.dumps(content)[:2000]
        else:
            content_str = str(content)[:2000]

        summary = await fast_llm.generate(
            system=(
                "Summarize this artifact in 2-3 concise sentences. "
                "Focus on key decisions, numbers, and conclusions. "
                "Output ONLY the summary, no preamble."
            ),
            user=(
                f"Artifact: \"{step.artifact_title}\" ({step.artifact_type})\n"
                f"Content:\n{content_str}"
            ),
            max_tokens=150,
            temperature=0.2,
        )
        return summary.strip()
    except Exception as e:
        logger.warning(f"Context summary extraction failed: {e}")
        return f"{step.artifact_title} ({step.artifact_type}) completed."


async def _finalize_completed(run_id: UUID, bg_task: RunBgTask, generation_job_id: UUID | None = None):
    """Mark a run as completed."""
    async with async_session_maker() as db:
        await db.execute(
            update(PlotRun)
            .where(PlotRun.id == run_id)
            .values(
                status="completed",
                finished_at=utcnow(),
                updated_at=utcnow(),
                state_log=PlotRun.state_log + [
                    {"ts": utcnow().isoformat(), "to": "completed", "reason": "all_steps_done"}
                ],
            )
        )
        if generation_job_id:
            await db.execute(
                update(GenerationJob)
                .where(GenerationJob.id == generation_job_id)
                .values(status="completed", finished_at=utcnow())
            )
        await db.commit()
    bg_task.emit({"type": "run_completed", "data": {"run_id": str(run_id)}})


async def _finalize_cancelled(run_id: UUID, bg_task: RunBgTask, generation_job_id: UUID | None = None):
    """Mark a run as cancelled and cancel pending steps."""
    async with async_session_maker() as db:
        await db.execute(
            update(RunStep)
            .where(RunStep.run_id == run_id, RunStep.status == "pending")
            .values(status="cancelled", updated_at=utcnow())
        )
        await db.execute(
            update(PlotRun)
            .where(PlotRun.id == run_id)
            .values(
                status="cancelled",
                finished_at=utcnow(),
                updated_at=utcnow(),
                state_log=PlotRun.state_log + [
                    {"ts": utcnow().isoformat(), "to": "cancelled", "reason": "user_request"}
                ],
            )
        )
        if generation_job_id:
            await db.execute(
                update(GenerationJob)
                .where(GenerationJob.id == generation_job_id)
                .values(status="cancelled", cancel_requested=True, finished_at=utcnow())
            )
        await db.commit()
    bg_task.emit({"type": "run_cancelled", "data": {"run_id": str(run_id)}})


# =============================================================================
# HELPERS
# =============================================================================


async def _load_grouping_context(
    db: AsyncSession, plot: Plot | None, tasks_list: list[Task]
) -> tuple[dict[UUID, str], dict[UUID, UUID | None]]:
    """Load primary property grouping info for neighbor context."""
    group_label_map: dict[UUID, str] = {}
    task_group_map: dict[UUID, UUID | None] = {}

    if plot and plot.primary_property_id:
        opt_result = await db.execute(
            select(SelectOption).where(SelectOption.property_id == plot.primary_property_id)
        )
        group_label_map = {o.id: o.label for o in opt_result.scalars().all()}

        pv_result = await db.execute(
            select(PropertyValue.task_id, PropertyValue.value_option_id).where(
                PropertyValue.property_id == plot.primary_property_id,
                PropertyValue.task_id.in_([t.id for t in tasks_list]),
            )
        )
        task_group_map = {row.task_id: row.value_option_id for row in pv_result.all()}

    return group_label_map, task_group_map


# Cancel check — cached for 2s
_cancel_cache: dict[UUID, tuple[bool, float]] = {}


async def _is_cancelled(run_id: UUID) -> bool:
    """Check cancel flag, cached for 2s to reduce DB queries."""
    cached = _cancel_cache.get(run_id)
    if cached and (time.monotonic() - cached[1]) < 2.0:
        return cached[0]
    async with async_session_maker() as db:
        result = await db.execute(
            select(PlotRun.cancel_requested).where(PlotRun.id == run_id)
        )
        val = result.scalar() or False
    _cancel_cache[run_id] = (val, time.monotonic())
    return val


def _clear_cancel_cache(run_id: UUID):
    """Remove a run from the cancel cache when it finishes."""
    _cancel_cache.pop(run_id, None)


async def _heartbeat(run_id: UUID):
    """Update last_heartbeat_at every 30s."""
    while True:
        await asyncio.sleep(30)
        try:
            async with async_session_maker() as db:
                await db.execute(
                    update(PlotRun)
                    .where(PlotRun.id == run_id)
                    .values(last_heartbeat_at=utcnow())
                )
                await db.commit()
        except Exception as e:
            logger.warning(f"[run={run_id}] Heartbeat update failed: {e}")


async def recover_stale_runs():
    """On startup, mark running runs as paused (resumable) and reset running steps."""
    async with async_session_maker() as db:
        result = await db.execute(
            select(PlotRun).where(PlotRun.status == "running")
        )
        stale = result.scalars().all()
        for run in stale:
            run.status = "paused"
            run.state_log = [
                *(run.state_log or []),
                {"ts": utcnow().isoformat(), "to": "paused", "reason": "startup_recovery"},
            ]
            # Reset running steps to pending
            await db.execute(
                update(RunStep)
                .where(RunStep.run_id == run.id, RunStep.status == "running")
                .values(status="pending")
            )
        if stale:
            await db.commit()
            logger.info(f"Recovered {len(stale)} stale runs on startup")
