"""Chat action: generate_artifact."""

import logging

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
    try:
        artifact = await engine.generate_artifact(
            db=db,
            task_id=task.id,
            user_id=user_id,
            artifact_type=att_type,
            artifact_title=att_title,
        )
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
        return None
