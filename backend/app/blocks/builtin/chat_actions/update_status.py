"""Chat action: update_status."""

_STATUS_MAP = {
    "todo": "todo",
    "in_progress": "in_progress",
    "done": "done",
    "blocked": "blocked",
    "cancelled": "cancelled",
}


async def handler(db, task, plot, params, user_id, **kwargs):
    new_status_str = params.get("status", "")
    new_status = _STATUS_MAP.get(new_status_str)
    if not new_status:
        return None
    old_status = task.status
    task.status = new_status
    task.is_done = (new_status == "done")
    if plot and task.is_done and old_status != "done":
        plot.completed_tasks = (plot.completed_tasks or 0) + 1
    elif plot and not task.is_done and old_status == "done":
        plot.completed_tasks = max(0, (plot.completed_tasks or 0) - 1)
    return {"action": "update_status", "old": old_status, "new": new_status_str}
