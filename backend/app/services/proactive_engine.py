"""
Proactive AI Engine — Generates contextual notifications and suggestions.

Scans active plots for actionable insights and creates notifications:
  - Deadline approaching (tasks due within 3 days)
  - Tasks overdue (past due date)
  - Artifact suggestions (tasks without artifacts that could benefit)
  - Progress milestones (group completed, 50%/75%/100% thresholds)
  - Stale plots (no activity for 7+ days)
  - Dependency unblocked (blocking task completed)

Can be invoked:
  - On-demand via API endpoint (GET /api/notifications/scan)
  - Periodically via background scheduler (e.g., daily cron)
"""

import logging
from datetime import timedelta
from app.models.base import utcnow
from uuid import UUID

from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Plot,
    Task,
    Artifact,
    Notification,
    NotificationType,
    PlotCollaborator,
    PropertyValue,
    SelectOption,
)

logger = logging.getLogger(__name__)

# Thresholds
DEADLINE_WARNING_DAYS = 3
STALE_PLOT_DAYS = 7


async def scan_plot_for_notifications(
    db: AsyncSession,
    plot_id: UUID,
    user_id: UUID,
) -> list[Notification]:
    """Scan a single plot and generate any needed notifications."""

    now = utcnow()
    notifications: list[Notification] = []

    # Load plot
    result = await db.execute(
        select(Plot)
        .where(Plot.id == plot_id)
    )
    plot = result.scalar_one_or_none()
    if not plot:
        return []

    # Load tasks
    tasks_result = await db.execute(
        select(Task)
        .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
        .order_by(Task.order)
    )
    tasks = list(tasks_result.scalars().all())
    if not tasks:
        return []

    # Load recent notifications to avoid duplicates
    recent_cutoff = now - timedelta(days=1)
    recent_notifs_result = await db.execute(
        select(Notification.notification_type, Notification.task_id)
        .where(
            Notification.user_id == user_id,
            Notification.plot_id == plot_id,
            Notification.created_at >= recent_cutoff,
        )
    )
    recent_notifs = set((row[0], row[1]) for row in recent_notifs_result.all())

    def already_notified(ntype: NotificationType, task_id: UUID | None = None) -> bool:
        return (ntype, task_id) in recent_notifs

    # -------------------------------------------------------------------------
    # 1. DEADLINE APPROACHING — tasks due within DEADLINE_WARNING_DAYS
    # -------------------------------------------------------------------------
    today = now.date()
    deadline_threshold = today + timedelta(days=DEADLINE_WARNING_DAYS)
    upcoming_tasks = [
        t for t in tasks
        if t.due_date and today < t.due_date <= deadline_threshold
        and t.status not in ('done', 'cancelled')
        and not already_notified(NotificationType.DEADLINE_APPROACHING, t.id)
    ]
    if upcoming_tasks:
        task_names = [t.title for t in upcoming_tasks[:5]]
        body = f"{len(upcoming_tasks)} task{'s' if len(upcoming_tasks) > 1 else ''} due within {DEADLINE_WARNING_DAYS} days"
        if len(upcoming_tasks) <= 3:
            body += ": " + ", ".join(task_names)
        single_task = upcoming_tasks[0] if len(upcoming_tasks) == 1 else None
        notifications.append(Notification(
            user_id=user_id,
            plot_id=plot_id,
            task_id=single_task.id if single_task else None,
            notification_type=NotificationType.DEADLINE_APPROACHING,
            title=f"Deadlines approaching in {plot.name}",
            body=body,
            action_label="View tasks",
            action_url=f"/plots/{plot_id}/tasks/{single_task.id}" if single_task else f"/plots/{plot_id}",
            extra_data={"task_ids": [str(t.id) for t in upcoming_tasks[:5]], "task_names": task_names},
        ))

    # -------------------------------------------------------------------------
    # 2. TASKS OVERDUE — tasks past due date
    # -------------------------------------------------------------------------
    overdue_tasks = [
        t for t in tasks
        if t.due_date and t.due_date < today
        and t.status not in ('done', 'cancelled')
        and not already_notified(NotificationType.TASKS_OVERDUE)
    ]
    if overdue_tasks:
        task_names = [t.title for t in overdue_tasks[:5]]
        days_overdue = [(today - t.due_date).days for t in overdue_tasks]
        max_overdue = max(days_overdue)
        body = f"{len(overdue_tasks)} task{'s are' if len(overdue_tasks) > 1 else ' is'} overdue (up to {max_overdue} day{'s' if max_overdue > 1 else ''})"
        notifications.append(Notification(
            user_id=user_id,
            plot_id=plot_id,
            notification_type=NotificationType.TASKS_OVERDUE,
            title=f"Overdue tasks in {plot.name}",
            body=body,
            action_label="Reprioritize",
            action_url=f"/plots/{plot_id}",
            extra_data={"task_ids": [str(t.id) for t in overdue_tasks[:5]], "task_names": task_names},
        ))

    # -------------------------------------------------------------------------
    # 3. ARTIFACT SUGGESTIONS — tasks without artifacts that would benefit
    # -------------------------------------------------------------------------
    # Check for tasks in "in_progress" status without any artifacts
    artifact_counts_result = await db.execute(
        select(Artifact.task_id, func.count(Artifact.id))
        .where(Artifact.task_id.in_([t.id for t in tasks]))
        .group_by(Artifact.task_id)
    )
    artifact_counts = dict(artifact_counts_result.all())

    in_progress_without_artifacts = [
        t for t in tasks
        if t.status == 'in_progress'
        and t.id not in artifact_counts
        and not already_notified(NotificationType.ARTIFACT_SUGGESTION, t.id)
    ]
    # Only suggest for the most relevant task (don't spam)
    if in_progress_without_artifacts:
        task = in_progress_without_artifacts[0]
        notifications.append(Notification(
            user_id=user_id,
            plot_id=plot_id,
            task_id=task.id,
            notification_type=NotificationType.ARTIFACT_SUGGESTION,
            title=f"Generate artifacts for \"{task.title}\"?",
            body=f"This task is in progress but has no artifacts yet. Want Plot to generate relevant documents, spreadsheets, or checklists?",
            action_label="Generate artifacts",
            action_url=f"/plots/{plot_id}/tasks/{task.id}",
            extra_data={"task_title": task.title},
        ))

    # -------------------------------------------------------------------------
    # 4. MILESTONE REACHED — grouping property group completion
    # -------------------------------------------------------------------------
    if plot.primary_property_id:
        # Load select options for the primary grouping property
        group_opts_result = await db.execute(
            select(SelectOption).where(
                SelectOption.property_id == plot.primary_property_id
            )
        )
        group_options = {o.id: o for o in group_opts_result.scalars().all()}

        # Load property values linking tasks to groups
        pv_result = await db.execute(
            select(PropertyValue.task_id, PropertyValue.value_option_id).where(
                PropertyValue.property_id == plot.primary_property_id,
                PropertyValue.task_id.in_([t.id for t in tasks]),
            )
        )
        task_to_group = {row.task_id: row.value_option_id for row in pv_result.all()}
        task_map = {t.id: t for t in tasks}

        # Group tasks by option_id
        groups: dict[UUID, list[Task]] = {}
        for tid, opt_id in task_to_group.items():
            if opt_id and opt_id in group_options:
                groups.setdefault(opt_id, []).append(task_map[tid])

        for opt_id, group_tasks in groups.items():
            if not group_tasks:
                continue
            done_count = sum(1 for t in group_tasks if t.status == 'done')
            total_in_group = len(group_tasks)
            if total_in_group > 0 and done_count == total_in_group:
                opt = group_options[opt_id]
                if not already_notified(NotificationType.MILESTONE_REACHED):
                    notifications.append(Notification(
                        user_id=user_id,
                        plot_id=plot_id,
                        notification_type=NotificationType.MILESTONE_REACHED,
                        title=f"\"{opt.label}\" is complete!",
                        body=f"All {total_in_group} tasks in this group are done. Great progress on {plot.name}!",
                        action_label="View progress",
                        action_url=f"/plots/{plot_id}",
                        extra_data={"group_name": opt.label, "group_option_id": str(opt_id)},
                    ))

    # -------------------------------------------------------------------------
    # 5. STALE PLOT — no task updates for STALE_PLOT_DAYS
    # -------------------------------------------------------------------------
    if tasks:
        latest_update = max(t.updated_at for t in tasks)
        days_stale = (now - latest_update).days
        if days_stale >= STALE_PLOT_DAYS and not already_notified(NotificationType.STALE_PLOT):
            total_done = sum(1 for t in tasks if t.status == 'done')
            total = len(tasks)
            pct = round(total_done / total * 100) if total > 0 else 0
            notifications.append(Notification(
                user_id=user_id,
                plot_id=plot_id,
                notification_type=NotificationType.STALE_PLOT,
                title=f"{plot.name} needs attention",
                body=f"No activity for {days_stale} days. You're {pct}% complete ({total_done}/{total} tasks). Want to pick up where you left off?",
                action_label="Resume plot",
                action_url=f"/plots/{plot_id}",
                extra_data={"days_stale": days_stale, "completion_pct": pct},
            ))

    # Post agent comments on relevant tasks for key events
    try:
        from app.services.comment_service import post_agent_comment
        from app.models.enum import ContentType

        for t in overdue_tasks[:3]:
            days_over = (today - t.due_date).days
            await post_agent_comment(
                db=db, task_id=t.id, plot_id=plot_id,
                body=f"This task is **{days_over} day{'s' if days_over > 1 else ''} overdue**. Consider reprioritizing or updating the due date.",
                content_type=ContentType.AGENT_BLOCKER,
                user_id=user_id,
                dedupe_window=timedelta(hours=24),
            )

        for t in upcoming_tasks[:3]:
            days_left = (t.due_date - today).days
            await post_agent_comment(
                db=db, task_id=t.id, plot_id=plot_id,
                body=f"Deadline in **{days_left} day{'s' if days_left > 1 else ''}**. Make sure this is on track.",
                content_type=ContentType.AGENT_UPDATE,
                user_id=user_id,
                dedupe_window=timedelta(hours=24),
            )
    except Exception:
        logger.exception("Failed to post proactive agent comments for plot %s", plot_id)

    # Save all notifications
    for n in notifications:
        db.add(n)

    if notifications:
        await db.commit()
        logger.info(
            "Generated %d notifications for plot %s (user %s)",
            len(notifications), plot_id, user_id,
        )

    return notifications


async def scan_user_plots(
    db: AsyncSession,
    user_id: UUID,
) -> list[Notification]:
    """Scan all of a user's active plots for notifications."""

    # Find all plots this user owns or collaborates on
    owned = await db.execute(
        select(Plot.id).where(
            Plot.created_by_id == user_id,
            Plot.lifecycle == "active",
        )
    )
    collab = await db.execute(
        select(PlotCollaborator.plot_id).where(
            PlotCollaborator.user_id == user_id,
        )
    )

    plot_ids = set(row[0] for row in owned.all()) | set(row[0] for row in collab.all())

    all_notifications: list[Notification] = []
    for plot_id in plot_ids:
        try:
            notifications = await scan_plot_for_notifications(db, plot_id, user_id)
            all_notifications.extend(notifications)
        except Exception:
            logger.exception("Error scanning plot %s for user %s", plot_id, user_id)

    return all_notifications
