"""Chat action: update_description."""


async def handler(db, task, plot, params, user_id, **kwargs):
    new_desc = params.get("description", "").strip()
    if not new_desc:
        return None
    task.description = new_desc
    return {"action": "update_description"}
