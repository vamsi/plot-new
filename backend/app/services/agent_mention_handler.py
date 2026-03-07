"""
Agent Mention Handler — AI responds when @agent is mentioned in a comment.

Triggered as a fire-and-forget background task from the comment creation endpoint.
"""

import logging
from uuid import UUID

from sqlalchemy import select

from app.core.database import async_session_maker
from app.models.task import Task
from app.models.task_comment import TaskComment
from app.models.plot import Plot
from app.models.enum import ContentType

logger = logging.getLogger(__name__)


async def handle_agent_mention(comment_id: UUID, task_id: UUID, plot_id: UUID):
    """Background task: AI reads the comment and posts a reply."""
    try:
        async with async_session_maker() as db:
            # Load the triggering comment
            result = await db.execute(
                select(TaskComment).where(TaskComment.id == comment_id)
            )
            comment = result.scalar_one_or_none()
            if not comment:
                return

            # Load task context
            task_result = await db.execute(select(Task).where(Task.id == task_id))
            task = task_result.scalar_one_or_none()
            if not task:
                return

            # Load plot for context
            plot_result = await db.execute(select(Plot).where(Plot.id == plot_id))
            plot = plot_result.scalar_one_or_none()

            # Load recent comment history for context (last 10)
            recent_result = await db.execute(
                select(TaskComment)
                .where(
                    TaskComment.task_id == task_id,
                    TaskComment.deleted_at.is_(None),
                    TaskComment.parent_comment_id.is_(None),
                )
                .order_by(TaskComment.created_at.desc())
                .limit(10)
            )
            recent_comments = list(reversed(recent_result.scalars().all()))

            # Build context for AI
            context_parts = [
                f"Task: {task.title}",
                f"Status: {task.status}",
            ]
            if task.description:
                context_parts.append(f"Description: {task.description[:500]}")
            if plot:
                context_parts.append(f"Plot: {plot.name}")

            # Recent conversation
            conversation = []
            for rc in recent_comments:
                author = "Agent" if rc.author_type.value == "agent" else "User"
                conversation.append(f"{author}: {rc.body[:300]}")

            system_prompt = (
                "You are an AI assistant embedded in a project management tool. "
                "A user has mentioned you (@agent) in a comment on a task. "
                "Respond helpfully based on the task context and their message. "
                "Be concise and actionable. Keep your response focused."
            )

            user_prompt = (
                f"{'\\n'.join(context_parts)}\n\n"
                f"Recent comments:\n{'\\n'.join(conversation[-5:])}\n\n"
                f"The user said: {comment.body}"
            )

            # Call LLM
            from app.ai.client import LLMClient
            llm = LLMClient()
            response = await llm.generate(system=system_prompt, user=user_prompt, max_tokens=1024)

            if not response:
                return

            # Post agent reply
            from app.services.comment_service import post_agent_comment
            await post_agent_comment(
                db=db,
                task_id=task_id,
                plot_id=plot_id,
                body=response,
                content_type=ContentType.TEXT,
                reply_to_comment_id=comment_id,
                user_id=comment.user_id,
            )

    except Exception:
        logger.exception("Failed to handle agent mention for comment %s", comment_id)
