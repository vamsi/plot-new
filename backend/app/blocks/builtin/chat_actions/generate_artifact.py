"""Chat action: generate_artifact."""

import logging
import uuid as uuid_mod
from app.models.base import utcnow
from app.models.generation_job import GenerationJob

logger = logging.getLogger("app.blocks.chat_actions.generate_artifact")


async def handler(db, task, plot, params, user_id, *, engine=None, **kwargs):
    """Generate an artifact via the engine.

    Requires `engine` kwarg (the DecompositionEngine instance).
    """
    if engine is None:
        logger.warning("generate_artifact action called without engine")
        return None

    att_type = params.get("artifact_type", "document")
    att_title = params.get("title", "Generated Document")

    # Create GenerationJob for tracking
    job = GenerationJob(
        id=uuid_mod.uuid4(),
        plot_id=plot.id if plot else task.plot_id,
        created_by_id=user_id,
        status="running",
        total_artifacts=1,
        started_at=utcnow(),
        last_heartbeat_at=utcnow(),
        state_log=[{"ts": utcnow().isoformat(), "to": "running", "reason": "chat_action"}],
    )
    db.add(job)
    await db.flush()

    try:
        artifact = await engine.generate_artifact(
            db=db,
            task_id=task.id,
            user_id=user_id,
            artifact_type=att_type,
            artifact_title=att_title,
        )

        # Link artifact to job and mark completed
        artifact.generation_job_id = job.id
        artifact.generation_status = "completed"
        job.status = "completed"
        job.completed_artifacts = 1
        job.finished_at = utcnow()
        job.state_log = [
            *(job.state_log or []),
            {"ts": utcnow().isoformat(), "to": "completed", "reason": "chat_action_done"},
        ]

        # Artifact generation moves task to review
        old_status = task.status
        if old_status not in ("review", "done"):
            task.status = "review"
            # Adjust completed_tasks counter if transitioning away from done
            if plot and old_status == "done":
                plot.completed_tasks = max(0, (plot.completed_tasks or 0) - 1)
        return {
            "action": "generate_artifact",
            "artifact_id": str(artifact.id),
            "title": att_title,
            "type": att_type,
        }
    except Exception as e:
        logger.warning("Artifact generation failed in chat action: %s", e)
        # Mark job as failed
        job.status = "failed"
        job.failed_artifacts = 1
        job.error = str(e)[:500]
        job.finished_at = utcnow()
        job.state_log = [
            *(job.state_log or []),
            {"ts": utcnow().isoformat(), "to": "failed", "reason": str(e)[:200]},
        ]
        return None
