"""Chat action: add_checklist_item."""

from sqlalchemy.orm.attributes import flag_modified


async def handler(db, task, plot, params, user_id, **kwargs):
    title = params.get("title", "").strip()
    if not title:
        return None
    suggestions = task.ai_suggestions or {}
    checklist = suggestions.get("checklist", [])
    checklist.append({"title": title, "checked": False})
    suggestions["checklist"] = checklist
    task.ai_suggestions = suggestions
    flag_modified(task, "ai_suggestions")
    return {"action": "add_checklist_item", "title": title}
