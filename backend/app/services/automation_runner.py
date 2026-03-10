"""Automation Runner — lightweight tool loop for plot automations.

Forked from agent_runner.py. Key differences:
- No delegation tools (invoke_agent, list_available_agents, report_result)
- No memory tools (recall_memory, save_observation)
- No approval workflow
- No hierarchical invocation (depth, budget, chains)
- Auto-selects tools from prompt instead of manual toggles
- Always scoped to one plot (automation.plot_id)
"""
import json
import logging
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.ai.client import LLMClient, llm, track_usage, record_usage
from app.models.base import utcnow
from app.models.automation import Automation, AutomationRun
from app.models.task import Task
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.models.user import User
from app.models.task_comment import TaskComment
from app.models.artifact import Artifact
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.enum import AuthorType, ContentType

logger = logging.getLogger(__name__)

# Guardrail limits
DEFAULT_MAX_ACTIONS = 15
DEFAULT_MAX_TOKENS = 30_000
MAX_TOOL_LOOP_ITERATIONS = 20


# =============================================================================
# TOOL DEFINITIONS (read + write + output — no memory, no delegation)
# =============================================================================

AUTOMATION_TOOLS = {
    # ── Read tools ──
    "get_tasks": {
        "name": "get_tasks",
        "description": (
            "List tasks in the plot with optional filters. Returns an array of task summaries. "
            "Use this to discover task IDs before calling write tools."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "status": {"type": "string", "description": "Filter by status (todo, in_progress, review, done, cancelled)"},
                "assignee_id": {"type": "string", "description": "Filter by assignee UUID"},
                "date_from": {"type": "string", "description": "Filter tasks due >= this date (YYYY-MM-DD)"},
                "date_to": {"type": "string", "description": "Filter tasks due <= this date (YYYY-MM-DD)"},
                "limit": {"type": "integer", "description": "Max tasks to return (default 100)"},
            },
            "required": [],
        },
    },
    "get_task_detail": {
        "name": "get_task_detail",
        "description": "Get full detail for a single task: description, comments, checklist, artifacts.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
            },
            "required": ["task_id"],
        },
    },
    "get_plot_summary": {
        "name": "get_plot_summary",
        "description": "Get plot stats: total tasks, done count, overdue count, upcoming deadlines.",
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    # ── Write tools ──
    "create_task": {
        "name": "create_task",
        "description": "Create a new task in the plot.",
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Title of the task"},
                "description": {"type": "string", "description": "Optional description"},
                "priority": {"type": "string", "enum": ["urgent", "high", "medium", "low"]},
                "status": {"type": "string", "enum": ["todo", "in_progress", "review", "done"]},
            },
            "required": ["title"],
        },
    },
    "update_task_status": {
        "name": "update_task_status",
        "description": "Update the status of a task by UUID.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "status": {"type": "string", "enum": ["todo", "in_progress", "review", "done", "cancelled"]},
            },
            "required": ["task_id", "status"],
        },
    },
    "update_task_priority": {
        "name": "update_task_priority",
        "description": "Update the priority of a task by UUID.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "priority": {"type": "string", "enum": ["urgent", "high", "medium", "low"]},
            },
            "required": ["task_id", "priority"],
        },
    },
    "update_due_date": {
        "name": "update_due_date",
        "description": "Set or update the due date of a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "due_date": {"type": "string", "description": "Due date YYYY-MM-DD"},
            },
            "required": ["task_id", "due_date"],
        },
    },
    "post_comment": {
        "name": "post_comment",
        "description": "Post a comment on a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "body": {"type": "string", "description": "Comment text"},
            },
            "required": ["task_id", "body"],
        },
    },
    "update_description": {
        "name": "update_description",
        "description": "Update the description of a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "description": {"type": "string", "description": "New description"},
            },
            "required": ["task_id", "description"],
        },
    },
    "assign_task": {
        "name": "assign_task",
        "description": "Assign a task to a user from the collaborator list.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "user_id": {"type": "string", "description": "UUID of the user"},
            },
            "required": ["task_id", "user_id"],
        },
    },
    "update_task_title": {
        "name": "update_task_title",
        "description": "Rename a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "title": {"type": "string", "description": "New title"},
            },
            "required": ["task_id", "title"],
        },
    },
    "add_checklist_item": {
        "name": "add_checklist_item",
        "description": "Add a checklist item to a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "text": {"type": "string", "description": "Checklist item text"},
            },
            "required": ["task_id", "text"],
        },
    },
    "set_start_date": {
        "name": "set_start_date",
        "description": "Set or update the start date of a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_id": {"type": "string", "description": "UUID of the task"},
                "start_date": {"type": "string", "description": "Start date YYYY-MM-DD"},
            },
            "required": ["task_id", "start_date"],
        },
    },
    "bulk_update_status": {
        "name": "bulk_update_status",
        "description": "Update status of multiple tasks at once.",
        "input_schema": {
            "type": "object",
            "properties": {
                "updates": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "task_id": {"type": "string"},
                            "status": {"type": "string", "enum": ["todo", "in_progress", "review", "done", "cancelled"]},
                        },
                        "required": ["task_id", "status"],
                    },
                },
            },
            "required": ["updates"],
        },
    },
    # ── Output tools ──
    "send_notification": {
        "name": "send_notification",
        "description": "Send a notification to the automation owner with a summary or report.",
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Notification title (max 255 chars)"},
                "body": {"type": "string", "description": "Notification body text"},
            },
            "required": ["title", "body"],
        },
    },
}

# Tool categories for auto-selection
READ_TOOLS = {"get_tasks", "get_task_detail", "get_plot_summary"}
WRITE_TOOLS = {
    "create_task", "update_task_status", "update_task_priority", "update_due_date",
    "post_comment", "update_description", "assign_task", "update_task_title",
    "add_checklist_item", "set_start_date", "bulk_update_status",
}
OUTPUT_TOOLS = {"send_notification"}

# Keywords that indicate write tool usage
WRITE_KEYWORDS = {
    "create": {"create_task"},
    "add": {"create_task", "add_checklist_item"},
    "update": {"update_task_status", "update_task_priority", "update_due_date", "update_description", "update_task_title"},
    "change": {"update_task_status", "update_task_priority"},
    "set": {"update_due_date", "set_start_date"},
    "assign": {"assign_task"},
    "comment": {"post_comment"},
    "post": {"post_comment"},
    "remind": {"post_comment"},
    "nudge": {"post_comment"},
    "rename": {"update_task_title"},
    "status": {"update_task_status", "bulk_update_status"},
    "priority": {"update_task_priority"},
    "due": {"update_due_date"},
    "deadline": {"update_due_date"},
    "start": {"set_start_date"},
    "checklist": {"add_checklist_item"},
    "bulk": {"bulk_update_status"},
    "description": {"update_description"},
    "notify": {"send_notification"},
    "notification": {"send_notification"},
    "send": {"send_notification"},
    "summary": {"send_notification"},
    "report": {"send_notification"},
}


def auto_select_tools(prompt: str) -> list[dict]:
    """Auto-select tools based on the prompt content.

    Always includes read tools. Adds write/output tools based on keywords.
    """
    selected = set(READ_TOOLS)
    prompt_lower = prompt.lower()

    for keyword, tools in WRITE_KEYWORDS.items():
        if keyword in prompt_lower:
            selected.update(tools)

    # If no write tools were selected but prompt seems actionable, include all write tools
    if not (selected & WRITE_TOOLS) and any(w in prompt_lower for w in ("do", "take action", "fix", "resolve", "handle")):
        selected.update(WRITE_TOOLS)
        selected.update(OUTPUT_TOOLS)

    return [AUTOMATION_TOOLS[key] for key in selected if key in AUTOMATION_TOOLS]


# =============================================================================
# HELPERS
# =============================================================================

def _try_uuid(value: str) -> UUID | None:
    try:
        return UUID(value)
    except (ValueError, AttributeError):
        return None


async def _get_task_by_id(db: AsyncSession, plot_id: UUID, task_id_str: str) -> Task | None:
    uid = _try_uuid(task_id_str)
    if not uid:
        return None
    result = await db.execute(
        select(Task).where(Task.id == uid, Task.plot_id == plot_id, Task.trashed_at.is_(None))
    )
    return result.scalar_one_or_none()


# =============================================================================
# RICH CONTEXT BUILDER
# =============================================================================

async def _build_rich_context(db: AsyncSession, plot_id: UUID) -> str:
    """Build a comprehensive summary of the plot's current state."""
    plot_result = await db.execute(select(Plot).where(Plot.id == plot_id))
    plot = plot_result.scalar_one_or_none()
    if not plot:
        return "Plot not found."

    lines = [
        "=== PLOT ===",
        f"Name: {plot.name}",
        f"Description: {plot.description or 'N/A'}",
    ]
    if plot.start_date:
        lines.append(f"Start date: {plot.start_date}")
    if plot.end_date:
        lines.append(f"End date: {plot.end_date}")

    CONTEXT_TASK_LIMIT = 50
    count_result = await db.execute(
        select(func.count()).where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
    )
    total = count_result.scalar() or 0

    done_count_result = await db.execute(
        select(func.count()).where(
            Task.plot_id == plot_id, Task.trashed_at.is_(None),
            Task.status.in_(("done", "cancelled")),
        )
    )
    done_count = done_count_result.scalar() or 0

    tasks_result = await db.execute(
        select(Task)
        .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
        .options(
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
            selectinload(Task.assigned_to),
        )
        .order_by(Task.order)
        .limit(CONTEXT_TASK_LIMIT)
    )
    tasks = tasks_result.scalars().all()

    lines.append(f"\nCompletion: {done_count}/{total} tasks done")
    lines.append("\n=== TASKS ===")
    if total > CONTEXT_TASK_LIMIT:
        lines.append(f"(Showing first {CONTEXT_TASK_LIMIT} of {total} — use get_tasks for full list)")

    for t in tasks:
        priority = None
        for pv in (t.property_values or []):
            pd = pv.property_definition
            if pd and pd.system_key == "priority" and pv.option:
                priority = pv.option.value
                break

        assignee_name = None
        if t.assigned_to:
            assignee_name = t.assigned_to.full_name or t.assigned_to.email

        checklist = (t.ai_suggestions or {}).get("checklist", [])
        checklist_done = sum(1 for item in checklist if item.get("checked"))
        checklist_total = len(checklist)

        parts = [f"- ID: {t.id} | {t.title} | status: {t.status}"]
        if priority:
            parts.append(f"priority: {priority}")
        if assignee_name:
            parts.append(f"assignee: {assignee_name}")
        if t.due_date:
            parts.append(f"due: {t.due_date}")
        if checklist_total > 0:
            parts.append(f"checklist: {checklist_done}/{checklist_total}")
        lines.append(" | ".join(parts))

    # Collaborators
    collab_result = await db.execute(
        select(PlotCollaborator, User)
        .outerjoin(User, PlotCollaborator.user_id == User.id)
        .where(PlotCollaborator.plot_id == plot_id)
    )
    collabs = collab_result.all()

    owner_result = await db.execute(select(User).where(User.id == plot.created_by_id))
    owner = owner_result.scalar_one_or_none()

    lines.append("\n=== COLLABORATORS ===")
    if owner:
        lines.append(f"- {owner.full_name or owner.email} (owner) | id: {owner.id}")
    for collab, user in collabs:
        name = (user.full_name or user.email) if user else (collab.email or "pending")
        user_id_str = str(user.id) if user else "pending"
        lines.append(f"- {name} ({collab.role.value}) | id: {user_id_str}")

    return "\n".join(lines)


# =============================================================================
# TOOL EXECUTOR FACTORY
# =============================================================================

def _build_tool_executor(
    db: AsyncSession,
    automation: Automation,
    plot_id: UUID,
    actions_log: list[dict],
):
    """Build a tool executor function for automation tools."""

    async def _get_next_sequence(db_: AsyncSession, pid: UUID) -> int:
        result = await db_.execute(
            select(func.coalesce(func.max(Task.sequence_number), 0)).where(Task.plot_id == pid)
        )
        return (result.scalar() or 0) + 1

    async def executor(name: str, args: dict) -> dict:
        try:
            # ── Read tools ──
            if name == "get_tasks":
                query = (
                    select(Task)
                    .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
                    .options(
                        selectinload(Task.property_values).selectinload(PropertyValue.option),
                        selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
                        selectinload(Task.assigned_to),
                    )
                    .order_by(Task.order)
                )
                if args.get("status"):
                    query = query.where(Task.status == args["status"])
                if args.get("assignee_id"):
                    uid = _try_uuid(args["assignee_id"])
                    if uid:
                        query = query.where(Task.assigned_to_id == uid)
                if args.get("date_from"):
                    try:
                        d = date.fromisoformat(args["date_from"])
                        query = query.where(Task.due_date >= d)
                    except ValueError:
                        pass
                if args.get("date_to"):
                    try:
                        d = date.fromisoformat(args["date_to"])
                        query = query.where(Task.due_date <= d)
                    except ValueError:
                        pass
                task_limit = min(int(args.get("limit", 100) or 100), 200)
                query = query.limit(task_limit)
                result = await db.execute(query)
                tasks = result.scalars().all()

                task_list = []
                for t in tasks:
                    priority = None
                    for pv in (t.property_values or []):
                        pd = pv.property_definition
                        if pd and pd.system_key == "priority" and pv.option:
                            priority = pv.option.value
                            break
                    assignee_name = t.assigned_to.full_name or t.assigned_to.email if t.assigned_to else None
                    checklist = (t.ai_suggestions or {}).get("checklist", [])
                    task_list.append({
                        "id": str(t.id),
                        "title": t.title,
                        "status": t.status,
                        "priority": priority,
                        "assignee": assignee_name,
                        "due_date": str(t.due_date) if t.due_date else None,
                        "checklist_progress": f"{sum(1 for i in checklist if i.get('checked'))}/{len(checklist)}" if checklist else None,
                    })
                return {"content": json.dumps(task_list, default=str)}

            elif name == "get_task_detail":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}

                detail: dict = {
                    "id": str(task.id), "title": task.title, "status": task.status,
                    "description": task.description or "",
                }

                comments_result = await db.execute(
                    select(TaskComment)
                    .where(TaskComment.task_id == task.id, TaskComment.deleted_at.is_(None))
                    .order_by(TaskComment.created_at.desc()).limit(10)
                )
                detail["comments"] = [
                    {"author_type": c.author_type.value, "body": c.body[:500], "created_at": str(c.created_at)}
                    for c in reversed(comments_result.scalars().all())
                ]

                checklist = (task.ai_suggestions or {}).get("checklist", [])
                detail["checklist"] = checklist

                artifacts_result = await db.execute(
                    select(Artifact.id, Artifact.title, Artifact.artifact_type).where(Artifact.task_id == task.id)
                )
                detail["artifacts"] = [
                    {"id": str(a.id), "title": a.title, "type": a.artifact_type.value}
                    for a in artifacts_result.all()
                ]

                return {"content": json.dumps(detail, default=str)}

            elif name == "get_plot_summary":
                today = date.today()
                next_week = today + timedelta(days=7)
                tasks_result = await db.execute(
                    select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
                )
                tasks = tasks_result.scalars().all()
                total = len(tasks)
                done = sum(1 for t in tasks if t.status in ("done", "cancelled"))
                overdue = sum(1 for t in tasks if t.due_date and t.due_date < today and t.status not in ("done", "cancelled"))
                upcoming = [
                    {"id": str(t.id), "title": t.title, "due_date": str(t.due_date), "status": t.status}
                    for t in tasks
                    if t.due_date and today <= t.due_date <= next_week and t.status not in ("done", "cancelled")
                ]
                return {"content": json.dumps({"total_tasks": total, "done_count": done, "overdue_count": overdue, "upcoming_deadlines": upcoming}, default=str)}

            # ── Write tools ──

            elif name == "create_task":
                seq = await _get_next_sequence(db, plot_id)
                task = Task(
                    title=args["title"], description=args.get("description"),
                    status=args.get("status", "todo"), plot_id=plot_id,
                    created_by_id=automation.created_by_id, sequence_number=seq, order=seq,
                )
                db.add(task)
                await db.flush()
                if args.get("priority"):
                    from app.services.system_properties import set_priority_property_value
                    await set_priority_property_value(db=db, task_id=task.id, plot_id=plot_id, priority_value=args["priority"])
                    await db.flush()
                actions_log.append({"action": "create_task", "summary": f"Created task: {task.title}"})
                return {"content": f"Created task '{task.title}' (id: {task.id})"}

            elif name == "update_task_status":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                old = task.status
                task.status = args["status"]
                await db.flush()
                actions_log.append({"action": "update_task_status", "summary": f"'{task.title}': {old} -> {args['status']}"})
                return {"content": f"Updated '{task.title}' status: {old} -> {args['status']}"}

            elif name == "update_task_priority":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                from app.services.system_properties import set_priority_property_value
                await set_priority_property_value(db=db, task_id=task.id, plot_id=plot_id, priority_value=args["priority"])
                await db.flush()
                actions_log.append({"action": "update_task_priority", "summary": f"'{task.title}' priority -> {args['priority']}"})
                return {"content": f"Updated '{task.title}' priority to {args['priority']}"}

            elif name == "update_due_date":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                try:
                    task.due_date = date.fromisoformat(args["due_date"])
                except ValueError:
                    return {"content": f"Invalid date: {args['due_date']}. Use YYYY-MM-DD.", "is_error": True}
                await db.flush()
                actions_log.append({"action": "update_due_date", "summary": f"'{task.title}' due -> {args['due_date']}"})
                return {"content": f"Set '{task.title}' due date to {args['due_date']}"}

            elif name == "post_comment":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                comment = TaskComment(
                    task_id=task.id, body=args["body"],
                    author_type=AuthorType.AGENT, content_type=ContentType.TEXT,
                )
                db.add(comment)
                await db.flush()
                actions_log.append({"action": "post_comment", "summary": f"Commented on '{task.title}': {args['body'][:100]}"})
                return {"content": f"Posted comment on '{task.title}'"}

            elif name == "update_description":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                task.description = args["description"]
                await db.flush()
                actions_log.append({"action": "update_description", "summary": f"Updated description for '{task.title}'"})
                return {"content": f"Updated description for '{task.title}'"}

            elif name == "assign_task":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                user_uid = _try_uuid(args["user_id"])
                if not user_uid:
                    return {"content": f"Invalid user_id: {args['user_id']}", "is_error": True}
                plot_result = await db.execute(select(Plot.created_by_id).where(Plot.id == plot_id))
                owner_id = plot_result.scalar_one_or_none()
                if owner_id != user_uid:
                    collab_result = await db.execute(
                        select(PlotCollaborator.id).where(
                            PlotCollaborator.plot_id == plot_id, PlotCollaborator.user_id == user_uid
                        ).limit(1)
                    )
                    if not collab_result.scalar_one_or_none():
                        return {"content": f"User {args['user_id']} is not a collaborator.", "is_error": True}
                task.assigned_to_id = user_uid
                await db.flush()
                user_result = await db.execute(select(User).where(User.id == user_uid))
                user_obj = user_result.scalar_one_or_none()
                name = (user_obj.full_name or user_obj.email) if user_obj else str(user_uid)
                actions_log.append({"action": "assign_task", "summary": f"Assigned '{task.title}' to {name}"})
                return {"content": f"Assigned '{task.title}' to {name}"}

            elif name == "update_task_title":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                old = task.title
                task.title = args["title"]
                await db.flush()
                actions_log.append({"action": "update_task_title", "summary": f"Renamed '{old}' to '{args['title']}'"})
                return {"content": f"Renamed '{old}' to '{args['title']}'"}

            elif name == "add_checklist_item":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                suggestions = task.ai_suggestions or {}
                checklist = list(suggestions.get("checklist", []))
                checklist.append({"text": args["text"], "checked": False})
                suggestions["checklist"] = checklist
                task.ai_suggestions = {**suggestions}
                await db.flush()
                actions_log.append({"action": "add_checklist_item", "summary": f"Checklist item on '{task.title}': {args['text'][:80]}"})
                return {"content": f"Added checklist item to '{task.title}'"}

            elif name == "set_start_date":
                task = await _get_task_by_id(db, plot_id, args["task_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_id']}", "is_error": True}
                try:
                    task.start_date = date.fromisoformat(args["start_date"])
                except ValueError:
                    return {"content": f"Invalid date: {args['start_date']}. Use YYYY-MM-DD.", "is_error": True}
                await db.flush()
                actions_log.append({"action": "set_start_date", "summary": f"'{task.title}' start -> {args['start_date']}"})
                return {"content": f"Set '{task.title}' start date to {args['start_date']}"}

            elif name == "bulk_update_status":
                updates = args.get("updates", [])
                if not updates:
                    return {"content": "No updates provided.", "is_error": True}
                results = []
                for item in updates:
                    task = await _get_task_by_id(db, plot_id, item["task_id"])
                    if not task:
                        results.append(f"Not found: {item['task_id']}")
                        continue
                    old = task.status
                    task.status = item["status"]
                    results.append(f"'{task.title}': {old} -> {item['status']}")
                await db.flush()
                summary = "; ".join(results)
                actions_log.append({"action": "bulk_update_status", "summary": f"Bulk updated {len(updates)} tasks"})
                return {"content": f"Bulk status update: {summary}"}

            elif name == "send_notification":
                from app.models.notification import Notification
                notification = Notification(
                    user_id=automation.created_by_id,
                    plot_id=plot_id,
                    notification_type="automation_report",
                    title=args["title"][:255],
                    body=args["body"][:2000],
                    extra_data={"automation_id": str(automation.id), "automation_name": automation.name},
                )
                db.add(notification)
                await db.flush()
                actions_log.append({"action": "send_notification", "summary": f"Sent notification: {args['title'][:80]}"})
                return {"content": f"Notification sent: {args['title'][:80]}"}

            else:
                return {"content": f"Unknown tool: {name}", "is_error": True}

        except Exception as e:
            logger.exception(f"Tool execution error: {name}")
            return {"content": f"Error executing {name}: {str(e)}", "is_error": True}

    return executor


# =============================================================================
# MAIN RUNNER
# =============================================================================

async def run_automation(
    db: AsyncSession,
    automation: Automation,
    trigger_payload: dict | None = None,
) -> AutomationRun:
    """Run an automation with auto-selected tools and the tool loop."""
    trigger_payload = trigger_payload or {}
    trigger_type = trigger_payload.get("trigger", automation.trigger_type or "manual")

    run = AutomationRun(
        automation_id=automation.id,
        trigger_type=trigger_type,
        status="running",
    )
    db.add(run)
    await db.flush()

    actions_log: list[dict] = []
    run_steps: list[dict] = []
    plot_id = automation.plot_id

    try:
        # Build rich context
        context = await _build_rich_context(db, plot_id)

        # Auto-select tools from prompt
        tools = auto_select_tools(automation.prompt or "")
        if not tools:
            run.status = "failed"
            run.error_message = "No tools could be selected from the prompt."
            run.finished_at = utcnow()
            await db.commit()
            return run

        max_actions = automation.max_actions or DEFAULT_MAX_ACTIONS
        max_tokens = automation.max_tokens or DEFAULT_MAX_TOKENS

        # Build executor
        executor = _build_tool_executor(db, automation, plot_id, actions_log)

        # Prepare LLM call
        system_prompt = (
            f"You are an automation running on the plot described below. "
            f"Your task:\n\n{automation.prompt}\n\n"
            "Use the available tools to accomplish this task. "
            "All write tools require task_id (UUID). Use read tools first to discover IDs. "
            "Be concise and efficient. When done, provide a brief summary."
        )

        user_message = f"Current plot context:\n{context}"
        if trigger_payload.get("event"):
            user_message = (
                f"Event triggered: {json.dumps(trigger_payload, indent=2, default=str)}\n\n"
                f"Current plot context:\n{context}"
            )

        # Tool loop (Anthropic only — same pattern as agent_runner)
        messages = [{"role": "user", "content": user_message}]
        step_num = 0
        tool_calls_count = 0
        cumulative_tokens = 0
        last_text = ""

        with track_usage() as tracker:
            for iteration in range(MAX_TOOL_LOOP_ITERATIONS):
                response = await llm._call_with_capacity(
                    llm.anthropic_client.messages.create(
                        model=llm.model,
                        system=system_prompt,
                        messages=messages,
                        tools=tools,
                        max_tokens=4096,
                        temperature=0.4,
                        tool_choice={"type": "auto"},
                    )
                )

                input_tokens = getattr(response.usage, "input_tokens", 0)
                output_tokens = getattr(response.usage, "output_tokens", 0)
                record_usage(
                    content="[automation_tools_loop]",
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    model=llm.model,
                )
                cumulative_tokens += input_tokens + output_tokens

                if cumulative_tokens > max_tokens:
                    step_num += 1
                    run_steps.append({
                        "step": step_num, "type": "token_limit_reached",
                        "content": f"Token limit ({max_tokens}) exceeded (used: {cumulative_tokens}).",
                    })
                    break

                tool_uses = []
                for block in response.content:
                    if block.type == "text" and block.text.strip():
                        step_num += 1
                        run_steps.append({"step": step_num, "type": "thinking", "content": block.text.strip()})
                        last_text = block.text.strip()
                    elif block.type == "tool_use":
                        tool_uses.append(block)

                if not tool_uses:
                    break

                tool_results = []
                for tool_use in tool_uses:
                    if tool_calls_count >= max_actions:
                        step_num += 1
                        run_steps.append({"step": step_num, "type": "limit_reached", "content": f"Action limit ({max_actions}) reached"})
                        tool_results.append({
                            "type": "tool_result", "tool_use_id": tool_use.id,
                            "content": f"Action limit reached ({max_actions} max).", "is_error": True,
                        })
                        continue

                    result = await executor(tool_use.name, tool_use.input)
                    tool_calls_count += 1

                    content = result.get("content", "") if isinstance(result, dict) else str(result)
                    is_error = result.get("is_error", False) if isinstance(result, dict) else False

                    step_num += 1
                    run_steps.append({
                        "step": step_num, "type": "tool_call",
                        "tool": tool_use.name, "args": tool_use.input,
                        "result_summary": content[:200], "is_error": is_error,
                    })

                    tool_results.append({
                        "type": "tool_result", "tool_use_id": tool_use.id,
                        "content": content, "is_error": is_error,
                    })

                messages.append({"role": "assistant", "content": response.content})
                messages.append({"role": "user", "content": tool_results})

                if response.stop_reason == "end_turn":
                    break

        run.status = "completed"
        run.actions_taken = actions_log
        run.result_summary = last_text[:2000] if last_text else None
        run.tokens_used = tracker.total_tokens
        run.finished_at = utcnow()

    except Exception as e:
        logger.exception("Automation run failed: %s", automation.id)
        run.status = "failed"
        run.actions_taken = actions_log
        run.error_message = str(e)[:2000]
        run.finished_at = utcnow()

    run.run_steps = run_steps

    # Update automation stats
    automation.run_count = (automation.run_count or 0) + 1
    automation.last_run_at = utcnow()
    automation.last_status = run.status

    await db.commit()
    return run
