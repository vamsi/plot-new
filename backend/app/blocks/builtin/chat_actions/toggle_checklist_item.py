"""Chat action: toggle_checklist_item."""

from sqlalchemy.orm.attributes import flag_modified


async def handler(db, task, plot, params, user_id, **kwargs):
    index = params.get("index")
    if index is None:
        return None
    suggestions = task.ai_suggestions or {}
    checklist = suggestions.get("checklist", [])
    if 0 <= index < len(checklist):
        checklist[index]["checked"] = not checklist[index].get("checked", False)
        suggestions["checklist"] = checklist
        task.ai_suggestions = suggestions
        flag_modified(task, "ai_suggestions")
        return {
            "action": "toggle_checklist_item",
            "index": index,
            "title": checklist[index].get("title", ""),
            "checked": checklist[index]["checked"],
        }
    return None
