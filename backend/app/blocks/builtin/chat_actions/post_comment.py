"""Chat action: post_comment — Agent posts a visible comment on a task."""

from app.models.enum import ContentType


async def handler(db, task, plot, params, user_id, **kwargs):
    """Post a comment as the agent in the task's comment stream."""
    body = params.get("body", "").strip()
    if not body:
        return None

    from app.services.comment_service import post_agent_comment

    content_type_str = params.get("content_type", "agent_update")
    try:
        content_type = ContentType(content_type_str)
    except ValueError:
        content_type = ContentType.AGENT_UPDATE

    comment = await post_agent_comment(
        db=db,
        task_id=task.id,
        plot_id=plot.id if plot else task.plot_id,
        body=body,
        content_type=content_type,
        structured_data=params.get("structured_data"),
        user_id=user_id,
    )

    return {"action": "post_comment", "comment_id": str(comment.id), "status": "posted"}
