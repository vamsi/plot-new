"""
Comment Service — Central service for posting agent/system comments.

All agent comment posting goes through post_agent_comment().
Called from:
  1. Chat action `post_comment`
  2. @agent mention handler
  3. Proactive engine
"""

import logging
from datetime import timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import utcnow
from app.models.task_comment import TaskComment
from app.models.task import Task, TaskActivity
from app.models.enum import AuthorType, ContentType, ActivityType
from app.services.events import emit_event

logger = logging.getLogger(__name__)


async def post_agent_comment(
    db: AsyncSession,
    task_id: UUID,
    plot_id: UUID,
    body: str,
    content_type: ContentType = ContentType.AGENT_UPDATE,
    structured_data: dict | None = None,
    reply_to_comment_id: UUID | None = None,
    user_id: UUID | None = None,
    dedupe_window: timedelta | None = None,
) -> TaskComment:
    """Post a comment as the AI agent.

    Args:
        db: Database session.
        task_id: The task to comment on.
        plot_id: The plot containing the task.
        body: Comment body text (markdown).
        content_type: Type of agent content (update, suggestion, blocker, etc.).
        structured_data: Rich payload for frontend card rendering.
        reply_to_comment_id: If replying to a specific comment.
        user_id: The human user whose context triggered this (optional).
        dedupe_window: Reuse an existing identical agent comment inside this window.
    """
    if dedupe_window is not None:
        existing_result = await db.execute(
            select(TaskComment).where(
                TaskComment.task_id == task_id,
                TaskComment.author_type == AuthorType.AGENT,
                TaskComment.content_type == content_type,
                TaskComment.body == body,
                TaskComment.parent_comment_id == reply_to_comment_id,
                TaskComment.deleted_at.is_(None),
                TaskComment.created_at >= utcnow() - dedupe_window,
            )
            .order_by(TaskComment.created_at.desc())
            .limit(1)
        )
        existing_comment = existing_result.scalar_one_or_none()
        if existing_comment is not None:
            return existing_comment

    comment = TaskComment(
        task_id=task_id,
        body=body,
        author_type=AuthorType.AGENT,
        content_type=content_type,
        structured_data=structured_data,
        parent_comment_id=reply_to_comment_id,
        user_id=None,
        mentioned_user_ids=[],
        mentions_agent=False,
    )
    db.add(comment)
    await db.flush()

    activity = TaskActivity(
        task_id=task_id,
        user_id=user_id,
        activity_type=ActivityType.COMMENT_ADDED,
        description="Agent posted a comment",
        extra_data={"comment_id": str(comment.id), "author_type": "agent"},
    )
    db.add(activity)

    await db.commit()
    await db.refresh(comment)

    task_title_result = await db.execute(
        select(Task.title).where(Task.id == task_id)
    )
    task_title = task_title_result.scalar_one_or_none()

    # Emit event for notifications
    await emit_event(
        db=db,
        event_type="comment.created",
        plot_id=plot_id,
        task_id=task_id,
        user_id=user_id,
        payload={
            "comment_id": str(comment.id),
            "body_preview": body[:200],
            "author_type": "agent",
            "content_type": content_type.value,
            "mentions_agent": False,
            "mentioned_user_ids": [],
            "task_title": task_title,
        },
    )

    return comment
