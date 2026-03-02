"""Chat action: update_priority — writes through property system."""

from app.services.system_properties import PRIORITY_MAP, extract_priority


async def handler(db, task, plot, params, user_id, **kwargs):
    new_priority_str = params.get("priority", "")
    new_priority = PRIORITY_MAP.get(new_priority_str)
    if not new_priority:
        return None

    from app.services.system_properties import set_priority_property_value
    old_priority = extract_priority(task)

    await set_priority_property_value(db, task.id, task.plot_id, new_priority)
    return {"action": "update_priority", "old": old_priority, "new": new_priority}
