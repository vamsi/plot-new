"""
Notification Dispatcher — Bridge between domain events and user notifications.

When a domain event fires (task created, status changed, collaborator added, etc.),
this dispatcher determines who should be notified and creates Notification rows.

Key behaviors:
  - Excludes the actor (event.user_id) from recipients
  - 5-minute dedup window per (user, plot, notification_type, task_id) combo
  - Deep-links action_url to specific tasks when applicable
"""

import logging
from datetime import timedelta
from uuid import UUID

from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models.base import utcnow
from app.models.domain_event import DomainEvent
from app.models.notification import Notification, NotificationType
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator

logger = logging.getLogger(__name__)

DEDUP_WINDOW_MINUTES = 5

# Event type -> notification type mapping
EVENT_NOTIFICATION_MAP: dict[str, str] = {
    "task.status_changed": "",  # depends on new status
    "task.created": NotificationType.COLLABORATOR_ACTIVITY,
    "task.updated": NotificationType.COLLABORATOR_ACTIVITY,
    "task.trashed": NotificationType.COLLABORATOR_ACTIVITY,
    "task.deleted": NotificationType.COLLABORATOR_ACTIVITY,
    "collaborator.added": NotificationType.COLLABORATOR_JOINED,
    "comment.created": NotificationType.COMMENT_ADDED,
}


async def dispatch_notification(event_id: UUID, plot_id: UUID, event_type: str) -> None:
    """Load event from DB, determine recipients, create notifications."""
    if event_type not in EVENT_NOTIFICATION_MAP:
        return

    async with async_session_maker() as db:
        try:
            await _dispatch(db, event_id, plot_id, event_type)
        except Exception:
            logger.exception("Failed to dispatch notification for event %s", event_id)


async def _dispatch(db: AsyncSession, event_id: UUID, plot_id: UUID, event_type: str) -> None:
    # Load the event
    result = await db.execute(select(DomainEvent).where(DomainEvent.id == event_id))
    event = result.scalar_one_or_none()
    if not event:
        return

    actor_id = event.user_id
    payload = event.payload or {}
    task_id = event.task_id

    # Determine notification type and message
    notif_info = _build_notification_info(event_type, payload, task_id)
    if notif_info is None:
        return

    notif_type, title, body, action_label = notif_info

    # Build action URL
    action_url = f"/plots/{plot_id}"
    if task_id:
        action_url = f"/plots/{plot_id}/tasks/{task_id}"

    # Special case: collaborator.added sends COLLABORATOR_JOINED to the invitee only
    if event_type == "collaborator.added":
        invitee_id = payload.get("user_id")
        if invitee_id:
            await _create_notification_if_new(
                db,
                user_id=UUID(invitee_id),
                plot_id=plot_id,
                task_id=task_id,
                actor_id=actor_id,
                notif_type=NotificationType.COLLABORATOR_JOINED,
                title=title,
                body=body,
                action_label=action_label,
                action_url=action_url,
            )
        # Also notify the plot owner about the new collaborator
        result = await db.execute(select(Plot.created_by_id).where(Plot.id == plot_id))
        owner_id = result.scalar_one_or_none()
        if owner_id and owner_id != actor_id and (not invitee_id or str(owner_id) != invitee_id):
            await _create_notification_if_new(
                db,
                user_id=owner_id,
                plot_id=plot_id,
                task_id=task_id,
                actor_id=actor_id,
                notif_type=NotificationType.COLLABORATOR_ACTIVITY,
                title="New collaborator added",
                body=body,
                action_label="View plot",
                action_url=action_url,
            )
        await db.commit()
        return

    # Special case: comment.created — notify mentioned users + parent comment author
    if event_type == "comment.created":
        mentioned_ids = payload.get("mentioned_user_ids", [])
        parent_comment_id = payload.get("parent_comment_id")
        recipients_set: set[UUID] = set()
        allowed_recipients = set(await _get_plot_recipients(db, plot_id, exclude_user_id=None))

        # Mentioned users
        for uid_str in mentioned_ids:
            try:
                recipients_set.add(UUID(uid_str))
            except (ValueError, TypeError):
                pass

        # Parent comment author (reply notification)
        if parent_comment_id:
            from app.models.task_comment import TaskComment
            parent_result = await db.execute(
                select(TaskComment.user_id).where(TaskComment.id == UUID(parent_comment_id))
            )
            parent_author_id = parent_result.scalar_one_or_none()
            if parent_author_id:
                recipients_set.add(parent_author_id)

        # Agent comments → also notify task assignee + plot owner
        if payload.get("author_type") == "agent":
            from app.models.task import Task

            if task_id:
                assignee_result = await db.execute(
                    select(Task.assigned_to_id).where(Task.id == task_id)
                )
                assignee_id = assignee_result.scalar_one_or_none()
                if assignee_id:
                    recipients_set.add(assignee_id)

            owner_result = await db.execute(
                select(Plot.created_by_id).where(Plot.id == plot_id)
            )
            owner_id = owner_result.scalar_one_or_none()
            if owner_id:
                recipients_set.add(owner_id)

        recipients_set.intersection_update(allowed_recipients)

        # Exclude actor
        if actor_id:
            recipients_set.discard(actor_id)

        for user_id in recipients_set:
            await _create_notification_if_new(
                db,
                user_id=user_id,
                plot_id=plot_id,
                task_id=task_id,
                actor_id=actor_id,
                notif_type=notif_type,
                title=title,
                body=body,
                action_label=action_label,
                action_url=action_url,
            )

        if recipients_set:
            await db.commit()
        return

    # For all other events: notify all users with plot access except the actor
    recipients = await _get_plot_recipients(db, plot_id, exclude_user_id=actor_id)

    for user_id in recipients:
        await _create_notification_if_new(
            db,
            user_id=user_id,
            plot_id=plot_id,
            task_id=task_id,
            actor_id=actor_id,
            notif_type=notif_type,
            title=title,
            body=body,
            action_label=action_label,
            action_url=action_url,
        )

    if recipients:
        await db.commit()


def _build_notification_info(
    event_type: str, payload: dict, task_id: UUID | None,
) -> tuple[str, str, str, str] | None:
    """Return (notif_type, title, body, action_label) or None to skip."""
    task_title = payload.get("title", payload.get("task_title", "a task"))

    if event_type == "task.status_changed":
        new_status = payload.get("new_status", "")
        if new_status == "done":
            return (
                NotificationType.TASK_COMPLETED,
                f"Task completed: {task_title}",
                f'"{task_title}" has been marked as done.',
                "View task",
            )
        actor_name = payload.get("actor_name", "Someone")
        return (
            NotificationType.COLLABORATOR_ACTIVITY,
            f"Task updated: {task_title}",
            f'{actor_name} changed status to {new_status}.',
            "View task",
        )

    if event_type == "task.created":
        return (
            NotificationType.COLLABORATOR_ACTIVITY,
            f"New task: {task_title}",
            f'A new task "{task_title}" was created.',
            "View task",
        )

    if event_type in ("task.trashed", "task.deleted"):
        return (
            NotificationType.COLLABORATOR_ACTIVITY,
            f"Task removed: {task_title}",
            f'"{task_title}" was removed.',
            "View plot",
        )

    if event_type == "task.updated":
        return (
            NotificationType.COLLABORATOR_ACTIVITY,
            f"Task updated: {task_title}",
            f'"{task_title}" was updated.',
            "View task",
        )

    if event_type == "collaborator.added":
        email = payload.get("email", "someone")
        plot_name = payload.get("plot_name", "a plot")
        return (
            NotificationType.COLLABORATOR_JOINED,
            f"You were added to {plot_name}",
            f"You've been invited to collaborate on \"{plot_name}\".",
            "View plot",
        )

    if event_type == "comment.created":
        author_type = payload.get("author_type", "user")
        if author_type == "agent":
            return (
                NotificationType.COMMENT_ADDED,
                f"Agent update on {task_title}",
                f"Agent posted an update on \"{task_title}\".",
                "View comment",
            )
        body_preview = payload.get("body_preview", "")
        snippet = body_preview[:80] + "..." if len(body_preview) > 80 else body_preview
        return (
            NotificationType.COMMENT_ADDED,
            f"New comment on {task_title}",
            snippet or "Someone commented.",
            "View comment",
        )

    return None


async def _get_plot_recipients(
    db: AsyncSession, plot_id: UUID, exclude_user_id: UUID | None,
) -> list[UUID]:
    """Get all user IDs with access to a plot, excluding the actor."""
    # Get owner
    result = await db.execute(select(Plot.created_by_id).where(Plot.id == plot_id))
    owner_id = result.scalar_one_or_none()

    # Get collaborator user IDs
    result = await db.execute(
        select(PlotCollaborator.user_id)
        .where(
            PlotCollaborator.plot_id == plot_id,
            PlotCollaborator.user_id.isnot(None),
        )
    )
    collab_ids = [row[0] for row in result.all()]

    recipients = set()
    if owner_id:
        recipients.add(owner_id)
    recipients.update(collab_ids)

    if exclude_user_id:
        recipients.discard(exclude_user_id)

    return list(recipients)


async def _create_notification_if_new(
    db: AsyncSession,
    user_id: UUID,
    plot_id: UUID,
    task_id: UUID | None,
    actor_id: UUID | None,
    notif_type: str,
    title: str,
    body: str,
    action_label: str,
    action_url: str,
) -> None:
    """Create notification only if no duplicate exists within the dedup window."""
    cutoff = utcnow() - timedelta(minutes=DEDUP_WINDOW_MINUTES)

    filters = [
        Notification.user_id == user_id,
        Notification.plot_id == plot_id,
        Notification.notification_type == notif_type,
        Notification.created_at >= cutoff,
    ]
    if task_id:
        filters.append(Notification.task_id == task_id)
    if actor_id:
        filters.append(Notification.actor_id == actor_id)

    result = await db.execute(select(Notification.id).where(and_(*filters)).limit(1))
    if result.scalar_one_or_none():
        return  # Duplicate within dedup window

    notif = Notification(
        user_id=user_id,
        plot_id=plot_id,
        task_id=task_id,
        actor_id=actor_id,
        notification_type=notif_type,
        title=title,
        body=body,
        action_label=action_label,
        action_url=action_url,
    )
    db.add(notif)
