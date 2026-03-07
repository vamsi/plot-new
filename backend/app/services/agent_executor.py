"""Agent Executor — runs custom agents with LLM + tools."""
import json
import logging
from datetime import datetime, timezone
from uuid import UUID

from rapidfuzz import fuzz, process
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.client import LLMClient, llm, track_usage
from app.models.base import utcnow
from app.models.custom_agent import CustomAgent, AgentExecution
from app.models.task import Task
from app.models.plot import Plot

logger = logging.getLogger(__name__)

# =============================================================================
# TOOL DEFINITIONS
# =============================================================================

AGENT_TOOLS = {
    "create_task": {
        "name": "create_task",
        "description": "Create a new task in the plot.",
        "input_schema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "Title of the task"},
                "description": {"type": "string", "description": "Optional description"},
                "priority": {"type": "string", "enum": ["urgent", "high", "medium", "low"], "description": "Task priority"},
                "status": {"type": "string", "enum": ["todo", "in_progress", "review", "done"], "description": "Task status (default: todo)"},
            },
            "required": ["title"],
        },
    },
    "update_task_status": {
        "name": "update_task_status",
        "description": "Update the status of an existing task. Use task title to identify it.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_title_or_id": {"type": "string", "description": "Title or ID of the task to update"},
                "status": {"type": "string", "enum": ["todo", "in_progress", "review", "done", "cancelled"]},
            },
            "required": ["task_title_or_id", "status"],
        },
    },
    "update_task_priority": {
        "name": "update_task_priority",
        "description": "Update the priority of an existing task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_title_or_id": {"type": "string", "description": "Title or ID of the task"},
                "priority": {"type": "string", "enum": ["urgent", "high", "medium", "low"]},
            },
            "required": ["task_title_or_id", "priority"],
        },
    },
    "update_due_date": {
        "name": "update_due_date",
        "description": "Set or update the due date of a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_title_or_id": {"type": "string", "description": "Title or ID of the task"},
                "due_date": {"type": "string", "description": "Due date in YYYY-MM-DD format"},
            },
            "required": ["task_title_or_id", "due_date"],
        },
    },
    "post_comment": {
        "name": "post_comment",
        "description": "Post a comment on a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_title_or_id": {"type": "string", "description": "Title or ID of the task"},
                "body": {"type": "string", "description": "Comment text"},
            },
            "required": ["task_title_or_id", "body"],
        },
    },
    "update_description": {
        "name": "update_description",
        "description": "Update the description of a task.",
        "input_schema": {
            "type": "object",
            "properties": {
                "task_title_or_id": {"type": "string", "description": "Title or ID of the task"},
                "description": {"type": "string", "description": "New description for the task"},
            },
            "required": ["task_title_or_id", "description"],
        },
    },
}


# =============================================================================
# TASK MATCHING
# =============================================================================

def _try_uuid(value: str) -> UUID | None:
    try:
        return UUID(value)
    except (ValueError, AttributeError):
        return None


async def _match_task(db: AsyncSession, plot_id: UUID, query: str) -> Task | None:
    """Find a task by UUID or fuzzy title match."""
    uid = _try_uuid(query)
    if uid:
        result = await db.execute(
            select(Task).where(Task.id == uid, Task.plot_id == plot_id, Task.trashed_at.is_(None))
        )
        return result.scalar_one_or_none()

    # Fuzzy match by title
    result = await db.execute(
        select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
    )
    tasks = result.scalars().all()
    if not tasks:
        return None

    titles = {str(t.id): t.title for t in tasks}
    match = process.extractOne(query, titles, scorer=fuzz.WRatio, score_cutoff=60)
    if match:
        task_id = UUID(match[2])
        return next(t for t in tasks if t.id == task_id)
    return None


# =============================================================================
# CONTEXT BUILDER
# =============================================================================

async def _build_plot_context(db: AsyncSession, plot_id: UUID) -> str:
    """Build a concise summary of the plot's current state."""
    plot_result = await db.execute(select(Plot).where(Plot.id == plot_id))
    plot = plot_result.scalar_one_or_none()
    if not plot:
        return "Plot not found."

    tasks_result = await db.execute(
        select(Task)
        .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
        .order_by(Task.order)
        .limit(50)
    )
    tasks = tasks_result.scalars().all()

    total_count_result = await db.execute(
        select(func.count()).where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
    )
    total_count = total_count_result.scalar() or 0

    lines = [
        f"Plot: {plot.name}",
        f"Description: {plot.description or 'N/A'}",
        f"Total tasks: {total_count}",
        "",
        "Current tasks:",
    ]

    for i, t in enumerate(tasks, 1):
        parts = [f"{i}. [{t.status}]"]
        if t.priority:
            parts.append(f"({t.priority})")
        parts.append(t.title)
        if t.due_date:
            parts.append(f"(due: {t.due_date})")
        lines.append(" ".join(parts))

    if total_count > 50:
        lines.append(f"... and {total_count - 50} more tasks")

    return "\n".join(lines)


# =============================================================================
# TOOL EXECUTOR FACTORY
# =============================================================================

def _build_tool_executor(db: AsyncSession, agent: CustomAgent, plot_id: UUID, actions_log: list[dict]):
    """Build a tool executor function that runs tools against the plot."""

    async def _get_next_sequence(db: AsyncSession, plot_id: UUID) -> int:
        result = await db.execute(
            select(func.coalesce(func.max(Task.sequence_number), 0)).where(Task.plot_id == plot_id)
        )
        return (result.scalar() or 0) + 1

    async def executor(name: str, args: dict) -> dict:
        try:
            if name == "create_task":
                seq = await _get_next_sequence(db, plot_id)
                task = Task(
                    title=args["title"],
                    description=args.get("description"),
                    status=args.get("status", "todo"),
                    plot_id=plot_id,
                    created_by_id=agent.created_by_id,
                    sequence_number=seq,
                    order=seq,
                )
                db.add(task)
                await db.flush()
                # Set priority through property system if provided
                if args.get("priority"):
                    from app.services.system_properties import set_priority_property_value
                    await set_priority_property_value(db=db, task_id=task.id, plot_id=plot_id, priority_value=args["priority"])
                    await db.flush()
                actions_log.append({"action": "create_task", "summary": f"Created task: {task.title}"})
                return {"content": f"Created task '{task.title}' with status '{task.status}'"}

            elif name == "update_task_status":
                task = await _match_task(db, plot_id, args["task_title_or_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_title_or_id']}", "is_error": True}
                old_status = task.status
                task.status = args["status"]
                await db.flush()
                actions_log.append({"action": "update_task_status", "summary": f"Updated '{task.title}' status: {old_status} -> {args['status']}"})
                return {"content": f"Updated '{task.title}' status from {old_status} to {args['status']}"}

            elif name == "update_task_priority":
                task = await _match_task(db, plot_id, args["task_title_or_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_title_or_id']}", "is_error": True}
                from app.services.system_properties import set_priority_property_value
                await set_priority_property_value(db=db, task_id=task.id, plot_id=plot_id, priority_value=args["priority"])
                await db.flush()
                actions_log.append({"action": "update_task_priority", "summary": f"Updated '{task.title}' priority to {args['priority']}"})
                return {"content": f"Updated '{task.title}' priority to {args['priority']}"}

            elif name == "update_due_date":
                task = await _match_task(db, plot_id, args["task_title_or_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_title_or_id']}", "is_error": True}
                from datetime import date
                try:
                    task.due_date = date.fromisoformat(args["due_date"])
                except ValueError:
                    return {"content": f"Invalid date format: {args['due_date']}. Use YYYY-MM-DD.", "is_error": True}
                await db.flush()
                actions_log.append({"action": "update_due_date", "summary": f"Set '{task.title}' due date to {args['due_date']}"})
                return {"content": f"Set '{task.title}' due date to {args['due_date']}"}

            elif name == "post_comment":
                task = await _match_task(db, plot_id, args["task_title_or_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_title_or_id']}", "is_error": True}
                from app.models.task_comment import TaskComment
                from app.models.enum import AuthorType, ContentType
                comment = TaskComment(
                    task_id=task.id,
                    body=args["body"],
                    author_type=AuthorType.AGENT,
                    content_type=ContentType.TEXT,
                )
                db.add(comment)
                await db.flush()
                actions_log.append({"action": "post_comment", "summary": f"Commented on '{task.title}': {args['body'][:100]}"})
                return {"content": f"Posted comment on '{task.title}'"}

            elif name == "update_description":
                task = await _match_task(db, plot_id, args["task_title_or_id"])
                if not task:
                    return {"content": f"Task not found: {args['task_title_or_id']}", "is_error": True}
                task.description = args["description"]
                await db.flush()
                actions_log.append({"action": "update_description", "summary": f"Updated description for '{task.title}'"})
                return {"content": f"Updated description for '{task.title}'"}

            else:
                return {"content": f"Unknown tool: {name}", "is_error": True}

        except Exception as e:
            logger.exception(f"Tool execution error: {name}")
            return {"content": f"Error executing {name}: {str(e)}", "is_error": True}

    return executor


# =============================================================================
# MAIN EXECUTOR
# =============================================================================

async def _resolve_plot_id(db: AsyncSession, agent: CustomAgent, trigger_payload: dict) -> UUID | None:
    """Determine the plot_id for this execution.

    Priority:
    1. Explicit plot_id in webhook payload (must be in agent's allowed plots or agent has no restrictions)
    2. First plot in agent.plot_ids (if agent has specific plots)
    3. User's most recent plot (if agent has no plot restrictions)
    """
    allowed_ids = [UUID(str(p)) for p in (agent.plot_ids or [])]

    # Check payload for explicit plot_id
    payload_plot_id = trigger_payload.get("plot_id")
    if payload_plot_id:
        uid = _try_uuid(str(payload_plot_id))
        if uid:
            # If agent has specific plots, payload must match one of them
            if allowed_ids and uid not in allowed_ids:
                return None
            # Verify the plot exists and belongs to the agent's creator
            result = await db.execute(
                select(Plot.id).where(Plot.id == uid, Plot.created_by_id == agent.created_by_id)
            )
            if result.scalar_one_or_none():
                return uid

    # Use first assigned plot
    if allowed_ids:
        return allowed_ids[0]

    # No plot restrictions — fall back to user's most recent plot
    result = await db.execute(
        select(Plot.id)
        .where(Plot.created_by_id == agent.created_by_id)
        .order_by(Plot.updated_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def execute_agent(db: AsyncSession, agent: CustomAgent, trigger_payload: dict) -> AgentExecution:
    """Run a custom agent: LLM call with tools, execute actions, record result."""
    execution = AgentExecution(
        agent_id=agent.id,
        trigger_payload=trigger_payload,
        status="running",
    )
    db.add(execution)
    await db.flush()

    actions_log: list[dict] = []

    try:
        # 1. Resolve which plot to operate on
        plot_id = await _resolve_plot_id(db, agent, trigger_payload)
        if not plot_id:
            execution.status = "failed"
            execution.error_message = "No plot available. Specify plot_id in the webhook payload."
            execution.finished_at = utcnow()
            agent.execution_count = (agent.execution_count or 0) + 1
            agent.last_executed_at = utcnow()
            await db.commit()
            return execution

        # 2. Build plot context
        context = await _build_plot_context(db, plot_id)

        # 3. Build tool definitions from agent.enabled_tools
        enabled = agent.enabled_tools or list(AGENT_TOOLS.keys())
        tools = [AGENT_TOOLS[key] for key in enabled if key in AGENT_TOOLS]

        if not tools:
            execution.status = "failed"
            execution.error_message = "No valid tools enabled for this agent."
            execution.finished_at = utcnow()
            agent.execution_count = (agent.execution_count or 0) + 1
            agent.last_executed_at = utcnow()
            await db.commit()
            return execution

        # 4. Build tool executor
        executor = _build_tool_executor(db, agent, plot_id, actions_log)

        # 5. Call LLM with tools
        client = LLMClient(model=agent.model) if agent.model else llm

        system_prompt = (
            agent.instructions or
            "You are a helpful agent that manages tasks in a project management tool. "
            "Analyze the webhook payload and take appropriate actions using the available tools."
        )

        user_message = (
            f"Webhook trigger received:\n\n```json\n{json.dumps(trigger_payload, indent=2, default=str)}\n```\n\n"
            f"Current plot context:\n{context}"
        )

        with track_usage() as tracker:
            result_text = await client.generate_with_tools(
                system=system_prompt,
                messages=[{"role": "user", "content": user_message}],
                tools=tools,
                tool_executor=executor,
                max_iterations=10,
                max_tokens=4096,
                temperature=0.7,
            )

        # 6. Record success
        execution.status = "completed"
        execution.actions_taken = actions_log
        execution.result_summary = result_text[:2000] if result_text else None
        execution.tokens_used = tracker.total_tokens
        execution.finished_at = utcnow()

    except Exception as e:
        logger.exception(f"Agent execution failed: {agent.id}")
        execution.status = "failed"
        execution.actions_taken = actions_log
        execution.error_message = str(e)[:2000]
        execution.finished_at = utcnow()

    # 7. Update agent stats
    agent.execution_count = (agent.execution_count or 0) + 1
    agent.last_executed_at = utcnow()

    await db.commit()
    return execution
