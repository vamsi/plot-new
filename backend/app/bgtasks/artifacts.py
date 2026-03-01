"""
Background Batch Artifact Generation
=======================================
Generates all suggested artifacts (from ai_suggestions.artifact_hints)
for every task in a plot as a background asyncio task with SSE progress
streaming.

Usage:
    from app.bgtasks.artifacts import start_batch, stream_events, get_task

    task = start_batch(plot_id=..., user_id=..., mark_done=False)
    async for event_str in stream_events(str(plot_id)):
        yield event_str
"""

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from typing import AsyncGenerator
from uuid import UUID

from sqlalchemy import select

from app.core.database import async_session_maker
from app.models.plot import Plot
from app.models.task import Task
from app.models.artifact import Artifact
from app.models.property_value import PropertyValue
from app.models.select_option import SelectOption

from app.ai.client import fast_llm

logger = logging.getLogger("app.bgtasks.artifacts")

# In-memory registry of running/completed batch tasks.
# Keyed by plot_id (str). Cleaned up after tasks are done for > 10 minutes.
_tasks: dict[str, "ArtifactBatchTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes

# Max concurrent artifact generations (semaphore limit).
# Each generation is ~99% I/O wait (LLM HTTP call). DB pool supports
# 35 connections (15 + 20 overflow), so 10 concurrent is safe.
MAX_CONCURRENCY = 10


@dataclass
class ArtifactBatchTask:
    plot_id: str
    mark_done: bool = False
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


def start_batch(
    plot_id: str,
    user_id: UUID,
    mark_done: bool = False,
) -> ArtifactBatchTask:
    """Launch a background batch artifact generation task. Returns immediately."""
    _cleanup_old_tasks()

    task = ArtifactBatchTask(plot_id=plot_id, mark_done=mark_done)
    _tasks[plot_id] = task
    task._asyncio_task = asyncio.create_task(
        _run_batch(task=task, user_id=user_id)
    )
    return task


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
) -> Artifact:
    """Generate a single artifact in its own DB session using pre-loaded context."""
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
        )
    return artifact


async def _mark_task_done(task_id: UUID) -> None:
    """Mark a task as done in a fresh DB session."""
    async with async_session_maker() as db:
        t = await db.get(Task, task_id)
        if t and not t.is_done:
            t.is_done = True
            t.status = "done"
            await db.commit()


async def _run_batch(
    task: ArtifactBatchTask,
    user_id: UUID,
):
    """
    Background task that generates all suggested artifacts for a plot.

    Processes in parallel batches of BATCH_SIZE to speed up generation.
    Each artifact generation is independent — failures are logged and skipped.
    """
    try:
        async with async_session_maker() as db:
            # ── Load everything once ──────────────────────────────────────
            plot = await db.get(Plot, UUID(task.plot_id))
            plot_title = plot.name if plot else "Unknown Plot"
            plot_description = plot.description if plot else ""

            result = await db.execute(
                select(Task).where(Task.plot_id == UUID(task.plot_id))
            )
            tasks_list = result.scalars().all()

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
            # Count total artifact hints to decide if shared context is worthwhile
            total_hints = sum(
                len(hints) if isinstance(hints, list) else 0
                for t in tasks_list
                for hints in [(t.ai_suggestions or {}).get("artifact_hints", [])]
            )
            shared_context = ""
            if total_hints > 3:
                shared_context = await _build_shared_context(
                    plot_title, plot_description, tasks_list,
                )

            # ── Build work queue ─────────────────────────────────────────
            queue: list[tuple[UUID, str, str, str]] = []
            skipped = 0
            for t in tasks_list:
                suggestions = t.ai_suggestions or {}
                hints = suggestions.get("artifact_hints", [])
                if isinstance(hints, list):
                    for hint in hints:
                        if isinstance(hint, dict) and hint.get("type") and hint.get("title"):
                            if (t.id, hint["title"]) in existing_titles:
                                skipped += 1
                                continue
                            queue.append((
                                t.id,
                                t.title,
                                hint["type"],
                                hint["title"],
                            ))

            if skipped:
                logger.info(f"[BatchArtifact] Skipped {skipped} already-generated artifacts")

            task.total = len(queue)

            if task.total == 0:
                task.emit({
                    "type": "complete",
                    "data": {"total_generated": 0, "message": "No artifact hints found"},
                })
                return

            task.emit({
                "type": "started",
                "data": {"total": task.total},
            })

            # Build per-task tracking for mark_done:
            # task_id -> set of hint titles remaining in queue
            remaining_per_task: dict[UUID, set[str]] = {}
            if task.mark_done:
                for tid, _, _, htitle in queue:
                    remaining_per_task.setdefault(tid, set()).add(htitle)

            # Semaphore-based concurrency: each item runs independently,
            # limited to BATCH_SIZE concurrent generations. This avoids
            # the "wait for slowest in batch" problem of batched gather.
            sem = asyncio.Semaphore(MAX_CONCURRENCY)
            generated = 0
            failed = 0

            async def _process_one(
                idx: int,
                tid: UUID,
                task_title: str,
                hint_type: str,
                hint_title: str,
            ):
                nonlocal generated, failed

                async with sem:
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

                    try:
                        artifact = await _generate_single_artifact(
                            user_id, task_context_map[tid],
                            task.plot_id, plot_title, plot_description,
                            hint_type, hint_title,
                            shared_context=shared_context,
                        )
                        generated += 1
                        task.completed = generated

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
                        logger.error(
                            f"[BatchArtifact] Failed to generate '{hint_title}' "
                            f"for task '{task_title}': {e}",
                            exc_info=True,
                        )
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

                    # Track remaining artifacts per task for mark_done
                    if task.mark_done and tid in remaining_per_task:
                        remaining_per_task[tid].discard(hint_title)
                        if len(remaining_per_task[tid]) == 0:
                            try:
                                await _mark_task_done(tid)
                                task.emit({
                                    "type": "task_done",
                                    "data": {
                                        "task_id": str(tid),
                                        "task_title": task_title,
                                    },
                                })
                            except Exception as e:
                                logger.error(f"[BatchArtifact] Failed to mark task done: {tid}: {e}")

            # Launch all items concurrently — semaphore caps actual parallelism
            await asyncio.gather(
                *[
                    _process_one(i, tid, ttitle, htype, htitle)
                    for i, (tid, ttitle, htype, htitle) in enumerate(queue)
                ],
                return_exceptions=True,
            )

            task.emit({
                "type": "complete",
                "data": {
                    "total_generated": generated,
                    "total_failed": failed,
                    "total": task.total,
                },
            })

    except Exception as e:
        logger.error(f"[BatchArtifact] Batch generation failed for plot {task.plot_id}: {e}", exc_info=True)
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
    return f"data: {json.dumps(data)}\n\n"
