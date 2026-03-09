"""
Agent Dispatcher
==================
Dispatches individual run steps by calling the existing artifact generation
engine with shared context from prior completed steps.
"""

import logging
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import async_session_maker
from app.models.artifact import Artifact
from app.models.plot_run import RunStep

logger = logging.getLogger("app.services.agent_dispatcher")


async def dispatch_step(
    step: RunStep,
    *,
    task_title: str,
    task_description: str,
    acceptance_criteria: list[str],
    neighbor_titles: list[str],
    role: str,
    plot_id: str,
    plot_title: str,
    plot_description: str,
    shared_context_entries: list[dict],
    review_feedback: str | None,
    user_id: UUID,
) -> Artifact:
    """Generate an artifact for a single run step.

    Reuses the existing engine.generate_artifact_with_context() pipeline.
    Builds shared context from prior step summaries and injects rejection
    feedback if this is a re-run.
    """
    from app.ai import engine

    # Build shared context string from completed step summaries
    context_parts: list[str] = []
    if shared_context_entries:
        lines = ["COMPLETED WORK FROM THIS PROJECT:"]
        for i, entry in enumerate(shared_context_entries, 1):
            lines.append(
                f"\n[{i}. \"{entry.get('artifact_title', 'Untitled')}\" "
                f"({entry.get('artifact_type', 'unknown')}) for "
                f"\"{entry.get('task_title', 'Unknown task')}\"]\n"
                f"{entry.get('summary', '')}"
            )
        context_parts.append("\n".join(lines))

    # Inject rejection feedback if this is a retry after rejection
    if review_feedback:
        context_parts.insert(0, (
            f"USER FEEDBACK ON PREVIOUS ATTEMPT (attempt {step.attempt_number} of {step.max_attempts}):\n"
            f"\"{review_feedback}\"\n\n"
            f"Please regenerate this artifact addressing ALL feedback points above.\n"
            f"Preserve the good parts of the previous version while fixing the issues."
        ))

    shared_context_str = "\n\n---\n\n".join(context_parts) if context_parts else ""

    async with async_session_maker() as gen_db:
        artifact = await engine.generate_artifact_with_context(
            db=gen_db,
            task_id=step.task_id,
            user_id=user_id,
            artifact_type=step.artifact_type,
            artifact_title=step.artifact_title,
            plot_title=plot_title,
            plot_description=plot_description,
            task_title=task_title,
            task_description=task_description,
            acceptance_criteria=acceptance_criteria,
            neighbor_titles=neighbor_titles,
            plot_id=plot_id,
            role=role or "",
            shared_context=shared_context_str,
            from_suggestion=True,
            suggestion_title=step.artifact_title,
        )
        await gen_db.commit()

    return artifact
