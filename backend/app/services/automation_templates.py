"""Pre-built automation templates.

Users pick from these instead of configuring agents from scratch.
"""

AUTOMATION_TEMPLATES: dict[str, dict] = {
    "overdue_digest": {
        "name": "Daily overdue summary",
        "icon": "\u23f0",
        "trigger_type": "schedule",
        "trigger_config": {"cron": "0 9 * * *", "timezone": "UTC"},
        "prompt": (
            "List all overdue tasks (due_date in the past, status not done/cancelled). "
            "For each overdue task, post a brief comment reminding the team. "
            "Then send a notification summarizing the count and most critical items."
        ),
        "description": "Summarize overdue tasks every morning and post reminders.",
    },
    "deadline_reminder": {
        "name": "Deadline reminders",
        "icon": "\U0001f4c5",
        "trigger_type": "schedule",
        "trigger_config": {"cron": "0 9 * * *", "timezone": "UTC"},
        "prompt": (
            "Find tasks with due dates in the next 3 days that are not done or cancelled. "
            "Post a reminder comment on each one noting how many days remain. "
            "Send a notification listing upcoming deadlines."
        ),
        "description": "Remind about tasks due in the next 3 days.",
    },
    "weekly_progress": {
        "name": "Weekly progress report",
        "icon": "\U0001f4ca",
        "trigger_type": "schedule",
        "trigger_config": {"cron": "0 9 * * 1", "timezone": "UTC"},
        "prompt": (
            "Summarize progress for the past week: tasks completed, tasks still in progress, "
            "and upcoming tasks for the next week. Send a notification with the summary."
        ),
        "description": "Generate a weekly progress summary every Monday.",
    },
    "status_change_comment": {
        "name": "Auto-comment on changes",
        "icon": "\U0001f4ac",
        "trigger_type": "event",
        "trigger_config": {"event_type": "task.status_changed"},
        "prompt": (
            "A task's status just changed. Post a brief comment noting the status transition "
            "and any relevant context (e.g., if it moved to done, congratulate the team)."
        ),
        "description": "Post a comment whenever a task's status changes.",
    },
    "new_task_enrichment": {
        "name": "Auto-enrich new tasks",
        "icon": "\u2728",
        "trigger_type": "event",
        "trigger_config": {"event_type": "task.created"},
        "prompt": (
            "A new task was just created. If it has no description, add a helpful description "
            "based on its title. Add 3-5 checklist items as a starting point for the work."
        ),
        "description": "Add description and checklist items to new tasks.",
    },
    "stale_task_nudge": {
        "name": "Nudge stale tasks",
        "icon": "\U0001f4a4",
        "trigger_type": "schedule",
        "trigger_config": {"cron": "0 9 * * 1", "timezone": "UTC"},
        "prompt": (
            "Find in-progress tasks that haven't been updated in over 7 days. "
            "Post a nudge comment on each asking if it's still being worked on. "
            "Send a notification listing all stale tasks."
        ),
        "description": "Nudge tasks stuck in progress for over a week.",
    },
    "custom": {
        "name": "Custom automation",
        "icon": "\u2699\ufe0f",
        "trigger_type": "manual",
        "trigger_config": {},
        "prompt": "",
        "description": "Create a custom automation with your own prompt and trigger.",
    },
}


def get_template(key: str) -> dict | None:
    """Return a template by key, or None."""
    return AUTOMATION_TEMPLATES.get(key)


def list_templates() -> list[dict]:
    """Return all templates as a list with keys."""
    return [{"key": k, **v} for k, v in AUTOMATION_TEMPLATES.items()]
