"""Chat action: update_due_date."""

from datetime import date


async def handler(db, task, plot, params, user_id, **kwargs):
    due_date_str = params.get("due_date", "")
    if not due_date_str:
        return None
    try:
        new_date = date.fromisoformat(due_date_str)
        old_date = str(task.due_date) if task.due_date else None
        task.due_date = new_date
        return {"action": "update_due_date", "old": old_date, "new": due_date_str}
    except ValueError:
        return None
