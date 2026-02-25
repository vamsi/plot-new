"""Chat action: update_priority."""

_PRIORITY_MAP = {
    "critical": "critical",
    "high": "high",
    "medium": "medium",
    "low": "low",
}


async def handler(db, task, plot, params, user_id, **kwargs):
    new_priority_str = params.get("priority", "")
    new_priority = _PRIORITY_MAP.get(new_priority_str)
    if not new_priority:
        return None
    old_priority = task.priority
    task.priority = new_priority
    return {"action": "update_priority", "old": old_priority, "new": new_priority_str}
