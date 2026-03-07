"""
Reusable Query Helpers
======================
Factory functions for correlated subqueries used across multiple endpoints.
"""

from sqlalchemy import select, func

from app.models.artifact import Artifact
from app.models.task import Task
from app.models.task_comment import TaskComment
from app.models.thread import Thread, Message
from app.models.enum import MessageRole


def artifact_count_subquery():
    """Correlated subquery: count of artifacts per task.

    Usage:
        query = select(Task, artifact_count_subquery()).where(...)
    """
    return (
        select(func.count(Artifact.id))
        .where(Artifact.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("artifact_count")
    )


def comment_count_subquery():
    """Correlated subquery: count of non-deleted comments per task.

    Usage:
        query = select(Task, comment_count_subquery()).where(...)
    """
    return (
        select(func.count(TaskComment.id))
        .where(TaskComment.task_id == Task.id, TaskComment.deleted_at.is_(None))
        .correlate(Task)
        .scalar_subquery()
        .label("comment_count")
    )


def last_ai_message_subquery(truncate_at: int = 150):
    """Correlated subquery: last AI assistant message for each task, truncated.

    Usage:
        query = select(Task, last_ai_message_subquery()).where(...)
    """
    return (
        select(func.substr(Message.content, 1, truncate_at))
        .join(Thread, Message.thread_id == Thread.id)
        .where(Thread.task_id == Task.id, Message.role == MessageRole.ASSISTANT)
        .correlate(Task)
        .order_by(Message.created_at.desc())
        .limit(1)
        .scalar_subquery()
        .label("last_ai_message")
    )
