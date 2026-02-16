"""
Background Batch Attachment Generation
=======================================
Generates all suggested attachments (from ai_suggestions.attachment_hints)
for every card in a plan as a background asyncio task with SSE progress
streaming.

Usage:
    from app.bgtasks.attachments import start_batch, stream_events, get_task

    task = start_batch(plan_id=..., user_id=...)
    async for event_str in stream_events(str(plan_id)):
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
from sqlalchemy.orm import selectinload

from app.core.database import async_session_maker
from app.models.plan import Plan
from app.models.card import Card
from app.models.attachment import Attachment

logger = logging.getLogger("app.bgtasks.attachments")

# In-memory registry of running/completed batch tasks.
# Keyed by plan_id (str). Cleaned up after tasks are done for > 10 minutes.
_tasks: dict[str, "AttachmentBatchTask"] = {}

# How long (seconds) to keep completed tasks in memory before cleanup
_CLEANUP_AGE_SECONDS = 600  # 10 minutes


@dataclass
class AttachmentBatchTask:
    plan_id: str
    events: list[dict] = field(default_factory=list)
    done: bool = False
    error: str | None = None
    total: int = 0
    completed: int = 0
    _asyncio_task: asyncio.Task | None = field(default=None, repr=False)
    _done_at: float | None = field(default=None, repr=False)

    def emit(self, event: dict):
        self.events.append(event)


def get_task(plan_id: str) -> AttachmentBatchTask | None:
    return _tasks.get(plan_id)


def start_batch(
    plan_id: str,
    user_id: UUID,
) -> AttachmentBatchTask:
    """Launch a background batch attachment generation task. Returns immediately."""
    _cleanup_old_tasks()

    task = AttachmentBatchTask(plan_id=plan_id)
    _tasks[plan_id] = task
    task._asyncio_task = asyncio.create_task(
        _run_batch(task=task, user_id=user_id)
    )
    return task


async def stream_events(plan_id: str) -> AsyncGenerator[str, None]:
    """
    Async generator that yields SSE-formatted strings from a batch task.

    Tracks a cursor into task.events and polls for new events every 100ms.
    Works even if called after the task has already completed (replays all events).
    """
    task = _tasks.get(plan_id)
    if not task:
        yield _sse({"type": "error", "data": {"message": "No batch task found for this plan"}})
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


async def count_pending_attachments(plan_id: str, user_id: UUID) -> int:
    """Count how many attachment hints exist for a plan that haven't been generated yet."""
    async with async_session_maker() as db:
        result = await db.execute(
            select(Card).where(Card.plan_id == UUID(plan_id))
        )
        cards = result.scalars().all()

        # Build set of already-generated attachments: (card_id, title)
        card_ids = [c.id for c in cards]
        att_result = await db.execute(
            select(Attachment.card_id, Attachment.title).where(
                Attachment.card_id.in_(card_ids)
            )
        ) if card_ids else None
        existing_titles: set[tuple] = {
            (row.card_id, row.title) for row in att_result.all()
        } if att_result else set()

        total = 0
        for card in cards:
            suggestions = card.ai_suggestions or {}
            hints = suggestions.get("attachment_hints", [])
            if isinstance(hints, list):
                for hint in hints:
                    if isinstance(hint, dict) and hint.get("title"):
                        if (card.id, hint["title"]) not in existing_titles:
                            total += 1
        return total


async def _run_batch(
    task: AttachmentBatchTask,
    user_id: UUID,
):
    """
    Background task that generates all suggested attachments for a plan.

    Processes sequentially to avoid LLM rate limits. Each attachment generation
    is independent — failures are logged and skipped, not fatal.
    """
    from app.ai import engine  # Import here to avoid circular imports

    try:
        async with async_session_maker() as db:
            # Load all cards with attachment hints
            result = await db.execute(
                select(Card).where(Card.plan_id == UUID(task.plan_id))
            )
            cards = result.scalars().all()

            # Build set of already-generated attachments: (card_id, title)
            card_ids = [c.id for c in cards]
            att_result = await db.execute(
                select(Attachment.card_id, Attachment.title).where(
                    Attachment.card_id.in_(card_ids)
                )
            ) if card_ids else None
            existing_titles: set[tuple[UUID, str]] = {
                (row.card_id, row.title) for row in att_result.all()
            } if att_result else set()

            # Build work queue: (card_id, card_title, hint_type, hint_title)
            # Skip hints where an attachment with matching title already exists
            queue: list[tuple[UUID, str, str, str]] = []
            skipped = 0
            for card in cards:
                suggestions = card.ai_suggestions or {}
                hints = suggestions.get("attachment_hints", [])
                if isinstance(hints, list):
                    for hint in hints:
                        if isinstance(hint, dict) and hint.get("type") and hint.get("title"):
                            if (card.id, hint["title"]) in existing_titles:
                                skipped += 1
                                continue
                            queue.append((
                                card.id,
                                card.title,
                                hint["type"],
                                hint["title"],
                            ))

            if skipped:
                logger.info(f"[BatchAttach] Skipped {skipped} already-generated attachments")

            task.total = len(queue)

            if task.total == 0:
                task.emit({
                    "type": "complete",
                    "data": {"total_generated": 0, "message": "No attachment hints found"},
                })
                return

            task.emit({
                "type": "started",
                "data": {"total": task.total},
            })

            # Process each attachment sequentially
            generated = 0
            failed = 0

            for i, (card_id, card_title, hint_type, hint_title) in enumerate(queue):
                task.emit({
                    "type": "progress",
                    "data": {
                        "current": i + 1,
                        "total": task.total,
                        "card_title": card_title,
                        "attachment_title": hint_title,
                        "attachment_type": hint_type,
                    },
                })

                try:
                    # Each generation gets its own DB session to avoid
                    # long-lived transactions
                    async with async_session_maker() as gen_db:
                        attachment = await engine.generate_attachment(
                            db=gen_db,
                            card_id=card_id,
                            user_id=user_id,
                            attachment_type=hint_type,
                            attachment_title=hint_title,
                        )

                    generated += 1
                    task.completed = generated

                    task.emit({
                        "type": "attachment_complete",
                        "data": {
                            "card_id": str(card_id),
                            "card_title": card_title,
                            "attachment_id": str(attachment.id),
                            "attachment_title": attachment.title,
                            "attachment_type": hint_type,
                            "type_label": attachment.type_label,
                            "type_color": attachment.type_color,
                            "current": i + 1,
                            "total": task.total,
                        },
                    })

                except Exception as e:
                    failed += 1
                    logger.error(
                        f"[BatchAttach] Failed to generate '{hint_title}' "
                        f"for card '{card_title}': {e}",
                        exc_info=True,
                    )
                    task.emit({
                        "type": "attachment_failed",
                        "data": {
                            "card_id": str(card_id),
                            "card_title": card_title,
                            "attachment_title": hint_title,
                            "error": str(e),
                            "current": i + 1,
                            "total": task.total,
                        },
                    })

            task.emit({
                "type": "complete",
                "data": {
                    "total_generated": generated,
                    "total_failed": failed,
                    "total": task.total,
                },
            })

    except Exception as e:
        logger.error(f"[BatchAttach] Batch generation failed for plan {task.plan_id}: {e}", exc_info=True)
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
