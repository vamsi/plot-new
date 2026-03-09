"""
Task Endpoints
==============
All task operations. Plot-first architecture.
"""

from copy import deepcopy
from datetime import datetime
from enum import Enum

from app.models.base import utcnow
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import and_, or_, select

from app.core.auth_context import AuthContext, require_auth
from app.models.task import Task, TaskActivity, TaskDependency
from app.models.plot import Plot
from app.endpoints.dependencies import PlotDep, PlotWriteDep, TaskDep, TaskWriteDep, plot_access_filter, TASK_EAGER_OPTIONS
from app.lib.query_helpers import artifact_count_subquery, comment_count_subquery, last_ai_message_subquery
from app.schemas import (
    TaskCreate,
    TaskUpdate,
    TaskResponse,
    TaskListResponse,
    TaskListWithContext,
    TaskActivityResponse,
    TaskActivityPageResponse,
    DependencyInfo,
    AddDependencyRequest,
)
from app.models.enum import ActivityType
from app.services.events import emit_event

router = APIRouter()


# =============================================================================
# SHARED SUBQUERIES (delegated to app.lib.query_helpers)
# =============================================================================

# Re-export for backward compat (used by share endpoints)
LAST_AI_MSG_SUBQUERY = last_ai_message_subquery()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

from app.services.system_properties import extract_priority as _extract_priority

TASK_ACTIVITY_TRACKED_FIELDS = (
    "title",
    "description",
    "status",
    "order",
    "start_date",
    "due_date",
    "assigned_to_id",
    "settings",
    "ai_suggestions",
)
TASK_ACTIVITY_SUPPRESSED_FIELDS = {"title", "description", "order", "sequence_number"}


def build_properties_dict(task: Task) -> dict:
    """Build properties dict keyed by property_definition ID for API response."""
    props: dict = {}

    # Single-value properties from property_values
    for pv in (task.property_values or []):
        entry: dict = {}
        if pv.value_option_id is not None:
            entry["value"] = str(pv.value_option_id)
            if pv.option:
                entry["option"] = {
                    "id": str(pv.option.id),
                    "value": pv.option.value,
                    "label": pv.option.label,
                    "color": pv.option.color,
                    "icon": pv.option.icon,
                }
        elif pv.value_text is not None:
            entry["value"] = pv.value_text
            entry["text"] = pv.value_text
        elif pv.value_number is not None:
            entry["value"] = float(pv.value_number)
            entry["number"] = float(pv.value_number)
        elif pv.value_date is not None:
            entry["value"] = str(pv.value_date)
            entry["date"] = str(pv.value_date)
        elif pv.value_bool is not None:
            entry["value"] = pv.value_bool
            entry["bool"] = pv.value_bool
        elif pv.value_user_id is not None:
            entry["value"] = str(pv.value_user_id)
            entry["user_id"] = str(pv.value_user_id)

        if entry:
            props[str(pv.property_id)] = entry

    # Multi-select values from junction table
    multi_groups: dict[str, list] = {}
    for msv in (task.multi_select_values or []):
        pid = str(msv.property_id)
        if pid not in multi_groups:
            multi_groups[pid] = []
        if msv.option:
            multi_groups[pid].append({
                "id": str(msv.option.id),
                "value": msv.option.value,
                "label": msv.option.label,
                "color": msv.option.color,
                "icon": msv.option.icon,
            })

    for pid, opts in multi_groups.items():
        props[pid] = {
            "value": "multi",
            "options": opts,
        }

    return props


def build_dep_list(links, ref_attr: str) -> list[DependencyInfo]:
    """Build a dependency info list from relationship links."""
    result = []
    for link in (links or []):
        ref = getattr(link, ref_attr)
        if ref:
            result.append(DependencyInfo(
                id=link.id,
                task_id=ref.id,
                title=ref.title,
                status=ref.status,
            ))
    return result


def _task_key(task: Task, plot_key: str | None = None) -> str:
    """Compute display key like 'MC-1' for a task.

    Uses explicit plot_key when provided, otherwise falls back to the
    eagerly-loaded task.plot relationship.
    """
    if plot_key:
        return f"{plot_key}-{task.sequence_number}"
    if hasattr(task, 'plot') and task.plot:
        return f"{task.plot.key}-{task.sequence_number}"
    raise ValueError(
        f"Cannot compute task key for task {task.id}: "
        "no plot_key provided and task.plot relationship not loaded"
    )


def _normalize_activity_value(value):
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (dict, list)):
        return deepcopy(value)
    return value


def _task_activity_snapshot(task: Task) -> dict:
    snapshot = {
        field: _normalize_activity_value(getattr(task, field))
        for field in TASK_ACTIVITY_TRACKED_FIELDS
    }
    snapshot["ai_generated"] = task.ai_generated
    snapshot["priority"] = _extract_priority(task)
    return snapshot


def _changed_task_fields(task: Task, original_snapshot: dict, requested_fields: set[str]) -> set[str]:
    return {
        field
        for field in requested_fields
        if original_snapshot.get(field) != _normalize_activity_value(getattr(task, field))
    }


def _encode_activity_cursor(created_at: datetime, activity_id: UUID) -> str:
    return f"{created_at.isoformat()}|{activity_id}"


def _parse_activity_cursor(cursor: str) -> tuple[datetime, UUID]:
    parts = cursor.split("|", 1)
    if len(parts) != 2:
        raise HTTPException(status_code=400, detail="Invalid cursor format")

    try:
        return datetime.fromisoformat(parts[0]), UUID(parts[1])
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid cursor format") from exc


def _apply_activity_cursor(query, cursor_data: tuple[datetime, UUID] | None):
    if cursor_data is None:
        return query

    cursor_dt, cursor_id = cursor_data
    return query.where(
        or_(
            TaskActivity.created_at < cursor_dt,
            and_(TaskActivity.created_at == cursor_dt, TaskActivity.id < cursor_id),
        )
    )


def _task_activity_to_response(activity: TaskActivity) -> TaskActivityResponse:
    return TaskActivityResponse(
        id=activity.id,
        task_id=activity.task_id,
        user_id=activity.user_id,
        activity_type=activity.activity_type,
        description=activity.description,
        old_value=activity.old_value,
        new_value=activity.new_value,
        metadata=activity.extra_data or {},
        created_at=activity.created_at,
        updated_at=activity.updated_at,
    )


def task_to_response(task: Task, plot_key: str | None = None) -> TaskResponse:
    return TaskResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=_extract_priority(task),
        order=task.order,
        sequence_number=task.sequence_number,
        key=_task_key(task, plot_key),
        start_date=task.start_date,
        due_date=task.due_date,
        ai_generated=task.ai_generated or False,
        ai_suggestions=task.ai_suggestions or {},
        trashed_at=task.trashed_at,
        plot_id=task.plot_id,
        assigned_to_id=task.assigned_to_id,
        parent_task_id=task.parent_task_id,
        dependency_ids=[dep.id for dep in task.dependencies] if task.dependencies else [],
        blocked_by=build_dep_list(task.blocked_by_links, "depends_on_ref"),
        blocking=build_dep_list(task.blocking_links, "task_ref"),
        properties=build_properties_dict(task),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def task_to_list_response(task: Task, artifact_count: int = 0, comment_count: int = 0, last_ai_message: str | None = None, plot_key: str | None = None) -> TaskListResponse:
    return TaskListResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=_extract_priority(task),
        order=task.order,
        sequence_number=task.sequence_number,
        key=_task_key(task, plot_key),
        start_date=task.start_date,
        due_date=task.due_date,
        trashed_at=task.trashed_at,
        ai_suggestions=task.ai_suggestions or {},
        assigned_to_id=task.assigned_to_id,
        dependency_count=len(task.dependencies) if task.dependencies else 0,
        artifact_count=artifact_count,
        comment_count=comment_count,
        last_ai_message=last_ai_message,
        blocked_by=build_dep_list(task.blocked_by_links, "depends_on_ref"),
        blocking=build_dep_list(task.blocking_links, "task_ref"),
        properties=build_properties_dict(task),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


# =============================================================================
# LIST / CREATE (under plot)
# =============================================================================

@router.get("/plots/{plot_id}/tasks", response_model=List[TaskListResponse])
async def list_tasks(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: Optional[int] = Query(None, ge=1),
    offset: int = Query(0, ge=0),
):
    """List all tasks in a plot."""
    query = (
        select(Task, artifact_count_subquery(), comment_count_subquery(), LAST_AI_MSG_SUBQUERY)
        .options(*TASK_EAGER_OPTIONS)
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
    )
    if status_filter:
        query = query.where(Task.status == status_filter)

    query = query.order_by(Task.order).offset(offset)
    if limit is not None:
        query = query.limit(limit)
    result = await auth.db.execute(query)
    rows = result.all()

    return [task_to_list_response(row[0], artifact_count=row[1], comment_count=row[2], last_ai_message=row[3], plot_key=plot.key) for row in rows]


@router.post("/plots/{plot_id}/tasks", response_model=TaskResponse, status_code=201)
async def create_task(
    data: TaskCreate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new task in the plot."""
    from app.services.key_generator import next_task_sequence
    [seq] = await next_task_sequence(auth.db, plot.id)

    task = Task(
        title=data.title,
        description=data.description,
        status=data.status or "todo",
        order=data.order or 0,
        sequence_number=seq,
        start_date=data.start_date,
        due_date=data.due_date,
        plot_id=plot.id,
        assigned_to_id=data.assigned_to_id,
        parent_task_id=data.parent_task_id,
        created_by_id=auth.user_id,
        ai_generated=False,
    )
    auth.db.add(task)
    await auth.db.flush()

    # Sync system properties (status, due_date, assigned_to — NOT priority)
    from app.services.system_properties import sync_task_columns_to_properties, set_priority_property_value
    changed = {"status"}
    if data.due_date:
        changed.add("due_date")
    if data.assigned_to_id:
        changed.add("assigned_to_id")
    await sync_task_columns_to_properties(db=auth.db, task=task, plot_id=plot.id, changed_fields=changed)

    # Write priority through property system (only if provided)
    if data.priority:
        await set_priority_property_value(db=auth.db, task_id=task.id, plot_id=plot.id, priority_value=data.priority)

    # Increment plot.total_tasks
    plot.total_tasks = (plot.total_tasks or 0) + 1

    await auth.db.commit()

    # Re-fetch with dependencies and property values eagerly loaded
    result = await auth.db.execute(
        select(Task)
        .options(*TASK_EAGER_OPTIONS)
        .where(Task.id == task.id)
    )
    task = result.scalar_one()

    # Emit domain event
    await emit_event(
        db=auth.db, event_type="task.created", plot_id=plot.id,
        task_id=task.id, user_id=auth.user_id,
        payload={"task": {"id": str(task.id), "title": task.title, "status": str(task.status)},
                 "plot": {"id": str(plot.id), "name": plot.name}},
    )

    return task_to_response(task, plot_key=plot.key)


# =============================================================================
# LIST ALL USER TASKS (cross-plot)
# =============================================================================

@router.get("/tasks", response_model=List[TaskListWithContext])
async def list_all_user_tasks(
    auth: AuthContext = Depends(require_auth),
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """List all tasks across all plots the user can access."""
    from app.lib.eager_loading import TASK_LIST

    query = (
        select(Task, artifact_count_subquery(), Plot.name.label("plot_name"), Plot.key.label("plot_key"))
        .join(Plot, Task.plot_id == Plot.id)
        .options(*TASK_LIST)
        .where(Task.trashed_at.is_(None), *plot_access_filter(auth.user_id))
    )
    if status_filter:
        query = query.where(Task.status == status_filter)

    query = query.order_by(Task.updated_at.desc()).offset(offset).limit(limit)
    result = await auth.db.execute(query)
    rows = result.all()

    return [
        TaskListWithContext(
            id=task.id,
            title=task.title,
            status=task.status,
            priority=_extract_priority(task),
            order=task.order,
            sequence_number=task.sequence_number,
            key=_task_key(task, plot_key=plot_key),
            start_date=task.start_date,
            due_date=task.due_date,
            ai_suggestions=task.ai_suggestions or {},
            assigned_to_id=task.assigned_to_id,
            dependency_count=len(task.dependencies) if task.dependencies else 0,
            artifact_count=artifact_count,
            properties=build_properties_dict(task),
            plot_id=task.plot_id,
            plot_name=plot_name,
            created_at=task.created_at,
            updated_at=task.updated_at,
        )
        for task, artifact_count, plot_name, plot_key in rows
    ]


# =============================================================================
# GET / UPDATE / DELETE (by task_id)
# =============================================================================

@router.get("/tasks/{task_id}", response_model=TaskResponse)
async def get_task(task: TaskDep):
    """Get a task by ID."""
    return task_to_response(task)


@router.patch("/tasks/{task_id}", response_model=TaskResponse)
async def update_task(
    data: TaskUpdate,
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update a task."""
    was_done = (task.status == "done")
    old_due_date = task.due_date
    update_data = data.model_dump(exclude_unset=True)

    # Snapshot original fields before mutation so no-op writes stay silent.
    original_snapshot = _task_activity_snapshot(task)

    # Pop priority from update_data — handled through property system
    priority_value = update_data.pop("priority", None)
    priority_was_set = "priority" in data.model_fields_set

    for field, value in update_data.items():
        setattr(task, field, value)

    changed_column_fields = _changed_task_fields(task, original_snapshot, set(update_data.keys()))
    priority_changed = priority_was_set and original_snapshot["priority"] != priority_value

    # Update plot.completed_tasks if done-ness changed
    now_done = (task.status == "done")
    if was_done != now_done:
        plot = await auth.db.get(Plot, task.plot_id)
        if plot:
            plot.completed_tasks = max(0, (plot.completed_tasks or 0) + (1 if now_done else -1))

    # Sync changed column fields to system properties (not priority)
    from app.services.system_properties import sync_task_columns_to_properties, set_priority_property_value, clear_priority_property_value
    await sync_task_columns_to_properties(
        db=auth.db, task=task, plot_id=task.plot_id,
        changed_fields=changed_column_fields,
    )

    # Route priority through property system
    if priority_changed:
        if priority_value:
            await set_priority_property_value(db=auth.db, task_id=task.id, plot_id=task.plot_id, priority_value=priority_value)
        else:
            await clear_priority_property_value(db=auth.db, task_id=task.id, plot_id=task.plot_id)

    # Cascade due_date changes to dependent tasks
    if "due_date" in changed_column_fields and task.due_date and old_due_date:
        from app.services.dependency_cascade import cascade_due_date_change
        await cascade_due_date_change(auth.db, task, old_due_date, task.due_date)

    # Detect status change for conditional event
    changed = set(changed_column_fields)
    if priority_changed:
        changed.add("priority")
    status_changed = "status" in changed
    activity_fields = set(changed)

    # Log activity for changed fields
    if "status" in activity_fields:
        auth.db.add(TaskActivity(
            task_id=task.id, user_id=auth.user_id,
            activity_type=ActivityType.STATUS_CHANGED,
            description=f"Changed status to {task.status}",
            old_value={"status": original_snapshot["status"]},
            new_value={"status": str(task.status)},
        ))
        activity_fields.discard("status")
    if "assigned_to_id" in activity_fields:
        auth.db.add(TaskActivity(
            task_id=task.id, user_id=auth.user_id,
            activity_type=ActivityType.ASSIGNED,
            description="Updated assignee",
        ))
        activity_fields.discard("assigned_to_id")
    if "ai_suggestions" in activity_fields:
        # Detect checklist changes
        old_checklist = (original_snapshot.get("ai_suggestions") or {}).get("checklist", []) if isinstance(original_snapshot.get("ai_suggestions"), dict) else []
        new_checklist = (task.ai_suggestions or {}).get("checklist", []) if isinstance(task.ai_suggestions, dict) else []
        old_count = len(old_checklist)
        new_count = len(new_checklist)
        old_done = sum(1 for i in old_checklist if isinstance(i, dict) and i.get("checked"))
        new_done = sum(1 for i in new_checklist if isinstance(i, dict) and i.get("checked"))
        if new_count != old_count:
            if new_count > old_count:
                desc = f"Added a sub-task ({new_count} total)"
            else:
                desc = f"Removed a sub-task ({new_count} total)"
        elif new_done != old_done:
            desc = f"Completed a sub-task ({new_done}/{new_count})"
        else:
            desc = f"Updated sub-tasks"
        auth.db.add(TaskActivity(
            task_id=task.id, user_id=auth.user_id,
            activity_type=ActivityType.UPDATED,
            description=desc,
            new_value={"subtasks_done": new_done, "subtasks_total": new_count},
        ))
        activity_fields.discard("ai_suggestions")
    remaining = activity_fields - TASK_ACTIVITY_SUPPRESSED_FIELDS
    if remaining:
        auth.db.add(TaskActivity(
            task_id=task.id, user_id=auth.user_id,
            activity_type=ActivityType.UPDATED,
            description=f"Updated {', '.join(sorted(remaining))}",
            old_value={k: original_snapshot.get(k) for k in remaining if k in original_snapshot},
            new_value={
                k: (priority_value if k == "priority" else _normalize_activity_value(getattr(task, k)))
                for k in remaining
            },
        ))

    await auth.db.commit()
    await auth.db.refresh(task)

    # Emit domain events
    plot = await auth.db.get(Plot, task.plot_id)
    plot_info = {"id": str(task.plot_id), "name": plot.name if plot else ""}
    task_info = {"id": str(task.id), "title": task.title, "status": str(task.status)}

    if changed:
        await emit_event(
            db=auth.db, event_type="task.updated", plot_id=task.plot_id,
            task_id=task.id, user_id=auth.user_id,
            payload={"task": task_info, "plot": plot_info, "changed_fields": sorted(changed)},
        )
        if status_changed:
            await emit_event(
                db=auth.db, event_type="task.status_changed", plot_id=task.plot_id,
                task_id=task.id, user_id=auth.user_id,
                payload={"task": task_info, "plot": plot_info, "new_status": str(task.status)},
            )

    # Capture edit signals for agent memory (fire-and-forget, never blocks)
    try:
        from app.services.agent_memory import capture_task_edit
        effective_update_data = {
            field: update_data[field]
            for field in changed_column_fields
            if field in update_data
        }
        if priority_changed:
            effective_update_data["priority"] = priority_value
        stored = await capture_task_edit(
            db=auth.db, user_id=auth.user_id, plot_id=task.plot_id,
            original_data=original_snapshot, updated_data=effective_update_data,
        )
        if stored > 0:
            await auth.db.commit()
    except Exception:
        pass

    result = await auth.db.execute(
        select(Task)
        .options(*TASK_EAGER_OPTIONS)
        .where(Task.id == task.id)
    )
    task = result.scalar_one()

    return task_to_response(task)


@router.delete("/tasks/{task_id}", status_code=204)
async def delete_task(
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Permanently delete a task."""
    plot = await auth.db.get(Plot, task.plot_id)
    task_info = {"id": str(task.id), "title": task.title, "status": str(task.status)}
    plot_info = {"id": str(task.plot_id), "name": plot.name if plot else ""}

    # Only decrement counters if task is NOT already trashed (counters already decremented on trash)
    if not task.trashed_at and plot:
        plot.total_tasks = max(0, (plot.total_tasks or 0) - 1)
        if task.status == "done":
            plot.completed_tasks = max(0, (plot.completed_tasks or 0) - 1)

    await auth.db.delete(task)
    await auth.db.commit()

    await emit_event(
        db=auth.db, event_type="task.deleted", plot_id=UUID(plot_info["id"]),
        user_id=auth.user_id,
        payload={"task": task_info, "plot": plot_info},
    )


# =============================================================================
# TRASH / RESTORE
# =============================================================================

@router.get("/plots/{plot_id}/tasks/trash", response_model=List[TaskListResponse])
async def list_trashed_tasks(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """List trashed tasks in a plot."""
    query = (
        select(Task, artifact_count_subquery())
        .options(*TASK_EAGER_OPTIONS)
        .where(Task.plot_id == plot.id, Task.trashed_at.isnot(None))
        .order_by(Task.trashed_at.desc())
    )
    result = await auth.db.execute(query)
    rows = result.all()

    return [task_to_list_response(row[0], artifact_count=row[1], plot_key=plot.key) for row in rows]


@router.post("/tasks/{task_id}/trash", response_model=TaskResponse)
async def trash_task(
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Soft-delete a task by setting trashed_at."""
    task.trashed_at = utcnow()

    # Decrement plot counters
    plot = await auth.db.get(Plot, task.plot_id)
    if plot:
        plot.total_tasks = max(0, (plot.total_tasks or 0) - 1)
        if task.status == "done":
            plot.completed_tasks = max(0, (plot.completed_tasks or 0) - 1)

    await auth.db.commit()
    await auth.db.refresh(task)

    await emit_event(
        db=auth.db, event_type="task.trashed", plot_id=task.plot_id,
        task_id=task.id, user_id=auth.user_id,
        payload={"task": {"id": str(task.id), "title": task.title}},
    )

    return task_to_response(task)


@router.post("/tasks/{task_id}/restore", response_model=TaskResponse)
async def restore_task(
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Restore a trashed task."""
    task.trashed_at = None

    # Re-increment plot counters
    plot = await auth.db.get(Plot, task.plot_id)
    if plot:
        plot.total_tasks = (plot.total_tasks or 0) + 1
        if task.status == "done":
            plot.completed_tasks = (plot.completed_tasks or 0) + 1

    await auth.db.commit()
    await auth.db.refresh(task)

    await emit_event(
        db=auth.db, event_type="task.restored", plot_id=task.plot_id,
        task_id=task.id, user_id=auth.user_id,
        payload={"task": {"id": str(task.id), "title": task.title}},
    )

    return task_to_response(task)


# =============================================================================
# ACTIVITIES
# =============================================================================

@router.get("/tasks/{task_id}/activities", response_model=TaskActivityPageResponse)
async def list_task_activities(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=200),
    cursor: Optional[str] = None,
):
    """List activities for a task with cursor pagination."""
    cursor_data = _parse_activity_cursor(cursor) if cursor else None
    query = _apply_activity_cursor(
        select(TaskActivity).where(TaskActivity.task_id == task.id),
        cursor_data,
    )
    query = query.order_by(TaskActivity.created_at.desc(), TaskActivity.id.desc()).limit(limit + 1)
    result = await auth.db.execute(query)
    activities = result.scalars().all()
    has_more = len(activities) > limit
    page_activities = activities[:limit]
    next_cursor = None
    if has_more and page_activities:
        last_activity = page_activities[-1]
        next_cursor = _encode_activity_cursor(last_activity.created_at, last_activity.id)

    return TaskActivityPageResponse(
        entries=[_task_activity_to_response(a) for a in page_activities],
        has_more=has_more,
        next_cursor=next_cursor,
    )


# =============================================================================
# DEPENDENCIES (blocked-by / blocking)
# =============================================================================

@router.post("/tasks/{task_id}/dependencies", response_model=TaskResponse)
async def add_dependency(
    data: AddDependencyRequest,
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Add a blocked-by dependency: task is blocked by depends_on_id."""
    # Self-dependency check
    if data.depends_on_id == task.id:
        raise HTTPException(status_code=400, detail="A task cannot depend on itself")

    # Validate target exists in same plot
    target = await auth.db.execute(
        select(Task).where(Task.id == data.depends_on_id, Task.plot_id == task.plot_id)
    )
    target_task = target.scalar_one_or_none()
    if not target_task:
        raise HTTPException(status_code=404, detail="Target task not found in this plot")

    # Duplicate check
    existing = await auth.db.execute(
        select(TaskDependency).where(
            TaskDependency.task_id == task.id,
            TaskDependency.depends_on_id == data.depends_on_id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Dependency already exists")

    # Circular dependency check via DFS (delegated to task_graph service)
    from app.services.task_graph import would_create_cycle
    if await would_create_cycle(auth.db, task.plot_id, task.id, data.depends_on_id):
        raise HTTPException(status_code=400, detail="Adding this dependency would create a cycle")

    # Create dependency
    dep = TaskDependency(task_id=task.id, depends_on_id=data.depends_on_id)
    auth.db.add(dep)
    auth.db.add(TaskActivity(
        task_id=task.id, user_id=auth.user_id,
        activity_type=ActivityType.DEPENDENCY_ADDED,
        description=f"Added dependency on \"{target_task.title}\"",
        new_value={"depends_on_id": str(data.depends_on_id), "depends_on_title": target_task.title},
    ))

    # Auto date cascade
    if target_task.due_date and task.due_date and task.due_date <= target_task.due_date:
        old_task_due_date = task.due_date
        from datetime import timedelta
        from app.services.dependency_cascade import cascade_due_date_change
        from app.services.system_properties import sync_task_columns_to_properties

        shift = (target_task.due_date - task.due_date).days + 1
        task.due_date = task.due_date + timedelta(days=shift)
        if task.start_date:
            task.start_date = task.start_date + timedelta(days=shift)

        await sync_task_columns_to_properties(
            db=auth.db,
            task=task,
            plot_id=task.plot_id,
            changed_fields={"due_date"},
        )
        await cascade_due_date_change(auth.db, task, old_task_due_date, task.due_date)

    await auth.db.commit()

    # Re-fetch with all relationships
    result = await auth.db.execute(
        select(Task)
        .options(*TASK_EAGER_OPTIONS)
        .where(Task.id == task.id)
    )
    task = result.scalar_one()
    return task_to_response(task)


@router.delete("/tasks/{task_id}/dependencies/{depends_on_id}", status_code=204)
async def remove_dependency(
    task: TaskWriteDep,
    depends_on_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Remove a blocked-by dependency."""
    result = await auth.db.execute(
        select(TaskDependency).where(
            TaskDependency.task_id == task.id,
            TaskDependency.depends_on_id == depends_on_id,
        )
    )
    dep = result.scalar_one_or_none()
    if not dep:
        raise HTTPException(status_code=404, detail="Dependency not found")

    # Get target task title for the activity description
    target_result = await auth.db.execute(select(Task.title).where(Task.id == depends_on_id))
    target_title = target_result.scalar_one_or_none() or "Unknown"
    auth.db.add(TaskActivity(
        task_id=task.id, user_id=auth.user_id,
        activity_type=ActivityType.UPDATED,
        description=f"Removed dependency on \"{target_title}\"",
    ))
    await auth.db.delete(dep)
    await auth.db.commit()
