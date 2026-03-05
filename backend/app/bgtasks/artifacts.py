"""
Background Batch Artifact Generation
=======================================
Generates all suggested artifacts (from ai_suggestions.artifact_hints)
for every task in a plot as a background asyncio task with SSE progress
streaming.

DB-backed tracking via GenerationJob model provides:
- Persistent progress tracking across page navigations
- Batch-level cancellation
- Heartbeat-based stale job detection
- Per-artifact error classification

Usage:
    from app.bgtasks.artifacts import start_batch, stream_events, get_task

    job, task = await start_batch(plot_id=..., user_id=..., db=db)
    async for event_str in stream_events(str(plot_id)):
        yield event_str
"""

import asyncio
import json
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import AsyncGenerator
from uuid import UUID

import httpx
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models.plot import Plot
from app.models.task import Task
from app.models.artifact import Artifact
from app.models.generation_job import GenerationJob
from app.models.property_value import PropertyValue
from app.models.select_option import SelectOption

from app.models.base import utcnow
from app.ai.client import fast_llm

logger = logging.getLogger("app.bgtasks.artifacts")

# In-memory registry of running/completed batch tasks.
# Keyed by plot_id (str). Cleaned up after tasks are done for > 10 minutes.
_tasks: dict[str, "ArtifactBatchTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes

# Max concurrent artifact generations (semaphore limit).
MAX_CONCURRENCY = 10

# Cancel check cache: job_id -> (is_cancelled, monotonic_time)
_cancel_cache: dict[UUID, tuple[bool, float]] = {}


@dataclass
class ArtifactBatchTask:
    plot_id: str
    job_id: UUID | None = None
    events: list[dict] = field(default_factory=list)
    done: bool = False
    error: str | None = None
    total: int = 0
    completed: int = 0
    _asyncio_task: asyncio.Task | None = field(default=None, repr=False)
    _done_at: float | None = field(default=None, repr=False)

    def emit(self, event: dict):
        self.events.append(event)


def get_task(plot_id: str) -> ArtifactBatchTask | None:
    return _tasks.get(plot_id)


async def start_batch(
    plot_id: str,
    user_id: UUID,
    db: AsyncSession,
    post_generation_status: str | None = None,
) -> tuple[GenerationJob, ArtifactBatchTask]:
    """Launch a background batch artifact generation task.

    Creates a GenerationJob and placeholder Artifact rows atomically,
    then launches the background worker. Returns (job, in_memory_task).

    Note: This function commits the provided db session to persist
    the job and placeholder rows before launching the background worker.
    """
    _cleanup_old_tasks()

    # Load plot tasks and determine work queue
    plot = await db.get(Plot, UUID(plot_id))
    result = await db.execute(
        select(Task).where(Task.plot_id == UUID(plot_id))
    )
    tasks_list = result.scalars().all()

    # Build set of already-generated artifacts: (task_id, title)
    task_ids = [t.id for t in tasks_list]
    att_result = await db.execute(
        select(Artifact.task_id, Artifact.title).where(
            Artifact.task_id.in_(task_ids)
        )
    ) if task_ids else None
    existing_titles: set[tuple[UUID, str]] = {
        (row.task_id, row.title) for row in att_result.all()
    } if att_result else set()

    # Build work queue: (task_id, task_title, hint_type, hint_title)
    queue: list[tuple[UUID, str, str, str]] = []
    for t in tasks_list:
        suggestions = t.ai_suggestions or {}
        hints = suggestions.get("artifact_hints", [])
        if isinstance(hints, list):
            for hint in hints:
                if isinstance(hint, dict) and hint.get("type") and hint.get("title"):
                    if (t.id, hint["title"]) not in existing_titles:
                        queue.append((t.id, t.title, hint["type"], hint["title"]))

    # Create GenerationJob
    job = GenerationJob(
        id=uuid.uuid4(),
        plot_id=UUID(plot_id),
        created_by_id=user_id,
        status="running",
        total_artifacts=len(queue),
        started_at=utcnow(),
        last_heartbeat_at=utcnow(),
        post_generation_status=post_generation_status,
        state_log=[{"ts": utcnow().isoformat(), "to": "running", "reason": "batch_start"}],
    )
    db.add(job)

    # Create placeholder Artifact rows
    from app.blocks import block_registry
    from app.ai.engine import _resolve_artifact_type_enum

    placeholder_map: dict[str, UUID] = {}  # "task_id:hint_title" -> artifact_id
    for tid, ttitle, htype, htitle in queue:
        art_id = uuid.uuid4()
        placeholder_map[f"{tid}:{htitle}"] = art_id

        # Get block type config for display info
        block = block_registry.get_artifact_type(htype)
        type_label = block.label if block else htype.replace("_", " ").title()
        type_color = block.color if block else "#6b7280"
        icon = block.icon if block else None

        placeholder = Artifact(
            id=art_id,
            title=htitle,
            artifact_type=_resolve_artifact_type_enum(htype),
            artifact_type_key=htype,
            content={},
            type_label=type_label,
            type_color=type_color,
            icon=icon,
            is_generated=False,
            is_suggested=True,
            from_suggestion=True,
            suggestion_title=htitle,
            extra_data={},
            task_id=tid,
            created_by_id=user_id,
            generation_status="pending",
            generation_job_id=job.id,
        )
        db.add(placeholder)

    await db.commit()

    # Build the 5-tuple work queue that _run_batch expects
    work_queue: list[tuple[UUID, str, str, str, UUID]] = [
        (tid, ttitle, htype, htitle, placeholder_map[f"{tid}:{htitle}"])
        for tid, ttitle, htype, htitle in queue
    ]

    # Create in-memory task for SSE streaming
    task = ArtifactBatchTask(plot_id=plot_id, job_id=job.id, total=len(work_queue))
    _tasks[plot_id] = task

    # Launch background worker
    task._asyncio_task = asyncio.create_task(
        _run_batch(task=task, user_id=user_id, job_id=job.id, work_queue=work_queue)
    )

    return job, task


async def start_retry(
    job_id: UUID,
    user_id: UUID,
    db: AsyncSession,
) -> tuple[GenerationJob, ArtifactBatchTask] | None:
    """Retry all failed artifacts from a previous generation job.

    Creates a new GenerationJob, resets failed artifacts, and launches
    the background worker with a retry_queue built from the failed artifacts.
    Returns (new_job, in_memory_task) or None if nothing to retry.
    """
    _cleanup_old_tasks()

    # Load original job
    original_job = await db.get(GenerationJob, job_id)
    if not original_job:
        return None

    # Find all failed artifacts linked to this job
    result = await db.execute(
        select(Artifact).where(
            Artifact.generation_job_id == job_id,
            Artifact.generation_status == "failed",
        )
    )
    failed_artifacts = result.scalars().all()

    if not failed_artifacts:
        return None

    # Load tasks for these artifacts (for titles)
    task_ids = list({a.task_id for a in failed_artifacts})
    task_result = await db.execute(
        select(Task).where(Task.id.in_(task_ids))
    )
    task_map = {t.id: t for t in task_result.scalars().all()}

    # Create new GenerationJob for the retry
    new_job = GenerationJob(
        id=uuid.uuid4(),
        plot_id=original_job.plot_id,
        created_by_id=user_id,
        status="running",
        total_artifacts=len(failed_artifacts),
        started_at=utcnow(),
        last_heartbeat_at=utcnow(),
        post_generation_status=original_job.post_generation_status,
        state_log=[{"ts": utcnow().isoformat(), "to": "running", "reason": f"retry_of_{job_id}"}],
    )
    db.add(new_job)

    # Reset failed artifacts: re-link to new job, clear error fields
    placeholder_map: dict[str, UUID] = {}
    retry_queue: list[tuple[UUID, str, str, str, UUID]] = []
    for art in failed_artifacts:
        art.generation_status = "pending"
        art.generation_error = None
        art.generation_error_code = None
        art.generation_started_at = None
        art.generation_job_id = new_job.id

        t = task_map.get(art.task_id)
        task_title = t.title if t else "Unknown"
        hint_type = art.artifact_type_key or "document"
        key = f"{art.task_id}:{art.title}"
        placeholder_map[key] = art.id
        retry_queue.append((art.task_id, task_title, hint_type, art.title, art.id))

    await db.commit()

    # Create in-memory task for SSE streaming
    plot_id = str(original_job.plot_id)
    batch_task = ArtifactBatchTask(plot_id=plot_id, job_id=new_job.id, total=len(retry_queue))
    _tasks[plot_id] = batch_task

    # Launch background worker with retry queue
    batch_task._asyncio_task = asyncio.create_task(
        _run_batch(
            task=batch_task,
            user_id=user_id,
            job_id=new_job.id,
            work_queue=retry_queue,
        )
    )

    return new_job, batch_task


async def stream_events(plot_id: str) -> AsyncGenerator[str, None]:
    """
    Async generator that yields SSE-formatted strings from a batch task.

    Tracks a cursor into task.events and polls for new events every 100ms.
    Works even if called after the task has already completed (replays all events).
    """
    task = _tasks.get(plot_id)
    if not task:
        yield _sse({"type": "error", "data": {"message": "No batch task found for this plot"}})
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


async def count_pending_artifacts(plot_id: str) -> int:
    """Count how many artifact hints exist for a plot that haven't been generated yet."""
    async with async_session_maker() as db:
        result = await db.execute(
            select(Task).where(Task.plot_id == UUID(plot_id))
        )
        tasks = result.scalars().all()

        # Build set of already-generated artifacts: (task_id, title)
        task_ids = [t.id for t in tasks]
        att_result = await db.execute(
            select(Artifact.task_id, Artifact.title).where(
                Artifact.task_id.in_(task_ids)
            )
        ) if task_ids else None
        existing_titles: set[tuple] = {
            (row.task_id, row.title) for row in att_result.all()
        } if att_result else set()

        total = 0
        for t in tasks:
            suggestions = t.ai_suggestions or {}
            hints = suggestions.get("artifact_hints", [])
            if isinstance(hints, list):
                for hint in hints:
                    if isinstance(hint, dict) and hint.get("title"):
                        if (t.id, hint["title"]) not in existing_titles:
                            total += 1
        return total


def _classify_error(e: Exception) -> str:
    """Classify an exception into an error code for structured tracking.

    Checks exception types first for reliability, then falls back to
    string matching for errors wrapped in generic Exception.
    """
    # httpx / stdlib type-based classification
    if isinstance(e, (httpx.TimeoutException, asyncio.TimeoutError)):
        return "llm_timeout"
    if isinstance(e, httpx.HTTPStatusError):
        if e.response.status_code == 429:
            return "llm_rate_limit"
        if e.response.status_code in (400, 422):
            return "parse_error"
    if isinstance(e, (json.JSONDecodeError, ValueError)):
        return "parse_error"

    # String-based fallback for wrapped errors
    msg = str(e).lower()
    if "timeout" in msg or "timed out" in msg:
        return "llm_timeout"
    if "rate" in msg and "limit" in msg:
        return "llm_rate_limit"
    if "content" in msg and ("filter" in msg or "policy" in msg or "safety" in msg):
        return "content_filter"
    return "unknown"


async def _is_cancelled(job_id: UUID) -> bool:
    """Check cancel flag, cached for 2s to reduce DB queries under high concurrency."""
    cached = _cancel_cache.get(job_id)
    if cached and (time.monotonic() - cached[1]) < 2.0:
        return cached[0]
    async with async_session_maker() as db:
        result = await db.execute(
            select(GenerationJob.cancel_requested).where(GenerationJob.id == job_id)
        )
        val = result.scalar() or False
    _cancel_cache[job_id] = (val, time.monotonic())
    return val


async def _heartbeat(job_id: UUID):
    """Update last_heartbeat_at every 30s so the reaper knows we're alive."""
    while True:
        await asyncio.sleep(30)
        try:
            async with async_session_maker() as db:
                await db.execute(
                    update(GenerationJob)
                    .where(GenerationJob.id == job_id)
                    .values(last_heartbeat_at=utcnow())
                )
                await db.commit()
        except Exception as e:
            logger.warning(f"[job={job_id}] Heartbeat update failed: {e}")


async def recover_stale_jobs():
    """On startup, mark any 'running' jobs as failed (previous server instance died)."""
    async with async_session_maker() as db:
        result = await db.execute(
            select(GenerationJob).where(GenerationJob.status == "running")
        )
        stale = result.scalars().all()
        for job in stale:
            job.status = "failed"
            job.error = "Server restarted during generation"
            job.finished_at = utcnow()
            job.state_log = [
                *(job.state_log or []),
                {"ts": utcnow().isoformat(), "to": "failed", "reason": "startup_recovery"},
            ]
            await db.execute(
                update(Artifact)
                .where(
                    Artifact.generation_job_id == job.id,
                    Artifact.generation_status.in_(["pending", "generating"]),
                )
                .values(generation_status="failed", generation_error="Server restarted during generation")
            )
        if stale:
            await db.commit()
            logger.info(f"Recovered {len(stale)} stale generation jobs on startup")


@dataclass
class _TaskContext:
    """Pre-loaded context for a single task, built once in _run_batch."""
    task_id: UUID
    task_title: str
    task_description: str
    acceptance_criteria: list[str]
    neighbor_titles: list[str]
    role: str = ""


async def _build_shared_context(
    plot_title: str,
    plot_description: str,
    tasks_list: list,
) -> str:
    """Extract shared project context for cross-artifact consistency.

    Makes one fast LLM call to distill key facts, dates, budget figures,
    stakeholder names, terminology, and constraints from the plot and tasks.
    Returns ~300-500 word context document.
    """
    # Build summary input from plot + tasks
    lines = [f"Project: {plot_title}"]
    if plot_description:
        lines.append(f"Description: {plot_description}")
    lines.append("")
    for t in tasks_list:
        suggestions = t.ai_suggestions or {}
        hints = suggestions.get("artifact_hints", [])
        hint_titles = [h.get("title", "") for h in hints if isinstance(h, dict)] if isinstance(hints, list) else []
        line = f"- {t.title}"
        if t.description:
            line += f": {t.description[:120]}"
        if hint_titles:
            line += f" [artifacts: {', '.join(hint_titles[:3])}]"
        lines.append(line)

    input_text = "\n".join(lines)

    try:
        context = await fast_llm.generate(
            system=(
                "You are a project analyst. Extract a concise shared context document "
                "from this project plan. Include:\n"
                "- Key facts and figures (dates, budgets, quantities)\n"
                "- Stakeholder names and roles mentioned\n"
                "- Brand voice and terminology to use consistently\n"
                "- Important constraints or requirements\n"
                "- Project timeline and milestones\n\n"
                "Output ONLY the context document, no headers or preamble. "
                "Keep it under 400 words. Be specific — extract actual values, "
                "not generic placeholders."
            ),
            user=input_text[:8000],
            max_tokens=800,
            temperature=0.3,
        )
        logger.info(f"[BatchArtifact] Generated shared context ({len(context)} chars)")
        return context.strip()
    except Exception as e:
        logger.warning(f"[BatchArtifact] Shared context generation failed, using plot description: {e}")
        return plot_description or ""


async def _generate_single_artifact(
    user_id: UUID,
    task_ctx: _TaskContext,
    plot_id: str,
    plot_title: str,
    plot_description: str,
    hint_type: str,
    hint_title: str,
    shared_context: str = "",
    placeholder_id: UUID | None = None,
    job_id: UUID | None = None,
) -> Artifact:
    """Generate a single artifact in its own DB session using pre-loaded context.

    When placeholder_id and job_id are provided, atomically deletes the
    placeholder, tags the new artifact, and increments the job counter
    in the same DB session — eliminating the duplicate-tile window.
    """
    from app.ai import engine

    async with async_session_maker() as gen_db:
        artifact = await engine.generate_artifact_with_context(
            db=gen_db,
            task_id=task_ctx.task_id,
            user_id=user_id,
            artifact_type=hint_type,
            artifact_title=hint_title,
            plot_title=plot_title,
            plot_description=plot_description,
            task_title=task_ctx.task_title,
            task_description=task_ctx.task_description,
            acceptance_criteria=task_ctx.acceptance_criteria,
            neighbor_titles=task_ctx.neighbor_titles,
            plot_id=plot_id,
            role=task_ctx.role,
            shared_context=shared_context,
            from_suggestion=True,
            suggestion_title=hint_title,
        )

        # Atomic: delete placeholder, tag real artifact, increment counter.
        # All in the same session that created the artifact (before commit).
        if placeholder_id:
            placeholder = await gen_db.get(Artifact, placeholder_id)
            if placeholder:
                await gen_db.delete(placeholder)
        if job_id:
            artifact.generation_status = "completed"
            artifact.generation_job_id = job_id
            await gen_db.execute(
                update(GenerationJob).where(GenerationJob.id == job_id)
                .values(completed_artifacts=GenerationJob.completed_artifacts + 1)
            )

        await gen_db.commit()
    return artifact


async def _update_task_status(task_id: UUID, target_status: str) -> None:
    """Move a task to the target status in a fresh DB session."""
    if target_status not in ("review", "done"):
        return
    async with async_session_maker() as db:
        t = await db.get(Task, task_id)
        if t and t.status not in ("review", "done"):
            t.status = target_status
            await db.commit()


async def _run_batch(
    task: ArtifactBatchTask,
    user_id: UUID,
    job_id: UUID,
    work_queue: list[tuple[UUID, str, str, str, UUID]],
):
    """
    Background task that generates all suggested artifacts for a plot.

    Processes in parallel with semaphore-based concurrency.
    Each artifact generation is independent — failures are logged and skipped.
    Cooperatively checks for cancellation between artifact generations.

    Args:
        work_queue: List of (task_id, task_title, hint_type, hint_title, artifact_id)
    """
    heartbeat_task = asyncio.create_task(_heartbeat(job_id))
    cancelled_count = 0

    try:
        async with async_session_maker() as db:
            # ── Load everything once ──────────────────────────────────────
            plot = await db.get(Plot, UUID(task.plot_id))
            plot_title = plot.name if plot else "Unknown Plot"
            plot_description = plot.description if plot else ""

            # Load post-generation task status from the job
            job_row = await db.get(GenerationJob, job_id)
            post_gen_status = job_row.post_generation_status if job_row else None

            result = await db.execute(
                select(Task).where(Task.plot_id == UUID(task.plot_id))
            )
            tasks_list = result.scalars().all()

            logger.info(f"[job={job_id}] Batch started: {task.total} artifacts for plot {task.plot_id}")

            # Load primary grouping property and its options (for neighbor context)
            group_label_map: dict[UUID, str] = {}  # option_id -> label
            task_group_map: dict[UUID, UUID | None] = {}  # task_id -> option_id
            if plot and plot.primary_property_id:
                # Load select options for the primary property
                opt_result = await db.execute(
                    select(SelectOption).where(
                        SelectOption.property_id == plot.primary_property_id
                    )
                )
                group_label_map = {
                    o.id: o.label for o in opt_result.scalars().all()
                }
                # Load property values for all tasks on this property
                pv_result = await db.execute(
                    select(PropertyValue.task_id, PropertyValue.value_option_id).where(
                        PropertyValue.property_id == plot.primary_property_id,
                        PropertyValue.task_id.in_([t.id for t in tasks_list]),
                    )
                )
                task_group_map = {
                    row.task_id: row.value_option_id for row in pv_result.all()
                }

            # ── Build per-task context (neighbors, acceptance criteria) ───
            # Group tasks by primary grouping property for neighbor lookups
            tasks_by_group: dict[UUID | None, list[Task]] = {}
            for t in tasks_list:
                group_id = task_group_map.get(t.id)
                tasks_by_group.setdefault(group_id, []).append(t)

            task_context_map: dict[UUID, _TaskContext] = {}
            for t in tasks_list:
                group_id = task_group_map.get(t.id)
                group_name = group_label_map.get(group_id, "") if group_id else ""
                # Neighbors: up to 10 tasks in same group (excluding self)
                siblings = tasks_by_group.get(group_id, [])
                neighbor_titles = [
                    f"[{group_name}] {n.title}" if group_name else n.title
                    for n in siblings[:11] if n.id != t.id
                ][:10]
                suggestions = t.ai_suggestions or {}
                task_context_map[t.id] = _TaskContext(
                    task_id=t.id,
                    task_title=t.title,
                    task_description=t.description or "",
                    acceptance_criteria=suggestions.get("acceptance_criteria", []),
                    neighbor_titles=neighbor_titles,
                    role=suggestions.get("role", ""),
                )

            # ── Build shared context for cross-artifact consistency ────────
            shared_context = ""
            if task.total > 3:
                shared_context = await _build_shared_context(
                    plot_title, plot_description, tasks_list,
                )

            queue = work_queue

            if task.total == 0:
                task.emit({
                    "type": "complete",
                    "data": {"total_generated": 0, "message": "No artifact hints found"},
                })
                return

            task.emit({
                "type": "started",
                "data": {"total": task.total, "job_id": str(job_id)},
            })

            # Build per-task tracking: task_id -> set of hint titles remaining in queue
            remaining_per_task: dict[UUID, set[str]] = {}
            for tid, _, _, htitle, _ in queue:
                remaining_per_task.setdefault(tid, set()).add(htitle)

            # Semaphore-based concurrency
            sem = asyncio.Semaphore(MAX_CONCURRENCY)
            generated = 0
            failed = 0

            async def _process_one(
                idx: int,
                tid: UUID,
                task_title: str,
                hint_type: str,
                hint_title: str,
                artifact_id: UUID,
            ):
                nonlocal generated, failed, cancelled_count

                async with sem:
                    # Check cancellation before starting
                    if await _is_cancelled(job_id):
                        cancelled_count += 1
                        logger.info(f"[job={job_id}][artifact={artifact_id}] Skipped (cancelled)")
                        return

                    logger.info(f"[job={job_id}][artifact={artifact_id}] Generating '{hint_title}' ({hint_type})")

                    task.emit({
                        "type": "progress",
                        "data": {
                            "current": idx + 1,
                            "total": task.total,
                            "task_title": task_title,
                            "artifact_title": hint_title,
                            "artifact_type": hint_type,
                        },
                    })

                    # Single session for pre-generation status + post-generation
                    # bookkeeping. The actual LLM call uses its own session internally.
                    async with async_session_maker() as adb:
                        # Mark artifact as generating
                        await adb.execute(
                            update(Artifact).where(Artifact.id == artifact_id)
                            .values(generation_status="generating", generation_started_at=utcnow())
                        )
                        await adb.commit()

                    start_time = time.monotonic()

                    try:
                        artifact = await _generate_single_artifact(
                            user_id, task_context_map[tid],
                            task.plot_id, plot_title, plot_description,
                            hint_type, hint_title,
                            shared_context=shared_context,
                            placeholder_id=artifact_id,
                            job_id=job_id,
                        )
                        generated += 1
                        task.completed = generated

                        elapsed = time.monotonic() - start_time
                        logger.info(f"[job={job_id}][artifact={artifact_id}] Completed in {elapsed:.1f}s")

                        task.emit({
                            "type": "artifact_complete",
                            "data": {
                                "task_id": str(tid),
                                "task_title": task_title,
                                "artifact_id": str(artifact.id),
                                "artifact_title": artifact.title,
                                "artifact_type": hint_type,
                                "type_label": artifact.type_label,
                                "type_color": artifact.type_color,
                                "current": idx + 1,
                                "total": task.total,
                            },
                        })

                    except Exception as e:
                        failed += 1
                        error_code = _classify_error(e)
                        logger.error(
                            f"[job={job_id}][artifact={artifact_id}] Failed ({error_code}): {e}",
                            exc_info=True,
                        )

                        async with async_session_maker() as adb:
                            await adb.execute(
                                update(Artifact).where(Artifact.id == artifact_id)
                                .values(
                                    generation_status="failed",
                                    generation_error=str(e)[:500],
                                    generation_error_code=error_code,
                                )
                            )
                            await adb.execute(
                                update(GenerationJob).where(GenerationJob.id == job_id)
                                .values(failed_artifacts=GenerationJob.failed_artifacts + 1)
                            )
                            await adb.commit()

                        task.emit({
                            "type": "artifact_failed",
                            "data": {
                                "task_id": str(tid),
                                "task_title": task_title,
                                "artifact_title": hint_title,
                                "error": str(e),
                                "current": idx + 1,
                                "total": task.total,
                            },
                        })

                    # Track remaining artifacts per task — update status when all complete
                    if tid in remaining_per_task:
                        remaining_per_task[tid].discard(hint_title)
                        if len(remaining_per_task[tid]) == 0 and post_gen_status:
                            try:
                                await _update_task_status(tid, post_gen_status)
                                task.emit({
                                    "type": "task_status_updated",
                                    "data": {
                                        "task_id": str(tid),
                                        "task_title": task_title,
                                        "new_status": post_gen_status,
                                    },
                                })
                            except Exception as e:
                                logger.error(f"[job={job_id}] Failed to update task status: {tid}: {e}")

            # Launch all items concurrently — semaphore caps actual parallelism
            await asyncio.gather(
                *[
                    _process_one(i, tid, ttitle, htype, htitle, art_id)
                    for i, (tid, ttitle, htype, htitle, art_id) in enumerate(queue)
                ],
                return_exceptions=True,
            )

            # Determine final job status
            was_cancelled = await _is_cancelled(job_id)

            if was_cancelled:
                # Bulk-update remaining pending artifacts
                async with async_session_maker() as adb:
                    await adb.execute(
                        update(Artifact)
                        .where(
                            Artifact.generation_job_id == job_id,
                            Artifact.generation_status == "pending",
                        )
                        .values(generation_status="cancelled")
                    )
                    await adb.execute(
                        update(GenerationJob).where(GenerationJob.id == job_id)
                        .values(
                            status="cancelled",
                            finished_at=utcnow(),
                            state_log=GenerationJob.state_log + [
                                {"ts": utcnow().isoformat(), "to": "cancelled", "reason": "user_request"}
                            ],
                        )
                    )
                    await adb.commit()

                logger.info(f"[job={job_id}] Batch cancelled: {generated} ok, {failed} failed, {cancelled_count} cancelled")

                task.emit({
                    "type": "cancelled",
                    "data": {
                        "total_generated": generated,
                        "total_failed": failed,
                        "total_cancelled": cancelled_count,
                        "total": task.total,
                    },
                })
            else:
                # Mark job as completed
                async with async_session_maker() as adb:
                    await adb.execute(
                        update(GenerationJob).where(GenerationJob.id == job_id)
                        .values(
                            status="completed",
                            finished_at=utcnow(),
                            state_log=GenerationJob.state_log + [
                                {"ts": utcnow().isoformat(), "to": "completed", "reason": "batch_done"}
                            ],
                        )
                    )
                    await adb.commit()

                logger.info(f"[job={job_id}] Batch complete: {generated} ok, {failed} failed")

                task.emit({
                    "type": "complete",
                    "data": {
                        "total_generated": generated,
                        "total_failed": failed,
                        "total": task.total,
                    },
                })

    except Exception as e:
        logger.error(f"[job={job_id}] Batch generation failed for plot {task.plot_id}: {e}", exc_info=True)

        # Mark job as failed
        try:
            async with async_session_maker() as adb:
                await adb.execute(
                    update(GenerationJob).where(GenerationJob.id == job_id)
                    .values(
                        status="failed",
                        error=str(e)[:500],
                        finished_at=utcnow(),
                        state_log=GenerationJob.state_log + [
                            {"ts": utcnow().isoformat(), "to": "failed", "reason": str(e)[:200]}
                        ],
                    )
                )
                # Mark remaining pending artifacts as failed
                await adb.execute(
                    update(Artifact)
                    .where(
                        Artifact.generation_job_id == job_id,
                        Artifact.generation_status.in_(["pending", "generating"]),
                    )
                    .values(generation_status="failed", generation_error=str(e)[:500])
                )
                await adb.commit()
        except Exception as db_err:
            logger.error(f"[job={job_id}] Failed to update job status on error: {db_err}")

        task.emit({"type": "error", "message": str(e)})
        task.error = str(e)
    finally:
        heartbeat_task.cancel()
        try:
            await heartbeat_task
        except asyncio.CancelledError:
            pass
        # Clean up cancel cache
        _cancel_cache.pop(job_id, None)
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

    # Evict stale cancel cache entries (> 5 min old)
    stale_cache = [
        jid for jid, (_, ts) in _cancel_cache.items()
        if (now - ts) > 300
    ]
    for jid in stale_cache:
        del _cancel_cache[jid]


def _sse(data: dict) -> str:
    """Format dict as SSE event string."""
    return f"data: {json.dumps(data)}\n\n"
