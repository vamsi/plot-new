"""
Task Endpoints
==============
All task operations. Plot-first architecture.
"""

from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.task import Task, TaskActivity, TaskDependency
from app.models.artifact import Artifact
from app.models.thread import Thread, Message
from app.models.enum import MessageRole
from app.models.plot import Plot
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.endpoints.dependencies import PlotDep, PlotWriteDep, TaskDep, TaskWriteDep, _plot_access_filter, TASK_EAGER_OPTIONS
from app.schemas import (
    TaskCreate,
    TaskUpdate,
    TaskResponse,
    TaskListResponse,
    TaskListWithContext,
    TaskActivityResponse,
    DependencyInfo,
    AddDependencyRequest,
)
from app.services.events import emit_event

router = APIRouter()


# =============================================================================
# SHARED SUBQUERIES
# =============================================================================

# Correlated subquery: last AI assistant message for each task (truncated to 150 chars).
# Used in list_tasks and public share endpoints.
LAST_AI_MSG_SUBQUERY = (
    select(func.substr(Message.content, 1, 150))
    .join(Thread, Message.thread_id == Thread.id)
    .where(Thread.task_id == Task.id, Message.role == MessageRole.ASSISTANT)
    .correlate(Task)
    .order_by(Message.created_at.desc())
    .limit(1)
    .scalar_subquery()
    .label("last_ai_message")
)


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

from app.services.system_properties import extract_priority as _extract_priority


def _build_properties_dict(task: Task) -> dict:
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


def _build_dep_list(links, ref_attr: str) -> list[DependencyInfo]:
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
        blocked_by=_build_dep_list(task.blocked_by_links, "depends_on_ref"),
        blocking=_build_dep_list(task.blocking_links, "task_ref"),
        properties=_build_properties_dict(task),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def task_to_list_response(task: Task, artifact_count: int = 0, last_ai_message: str | None = None, plot_key: str | None = None) -> TaskListResponse:
    return TaskListResponse(
        id=task.id,
        title=task.title,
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
        last_ai_message=last_ai_message,
        blocked_by=_build_dep_list(task.blocked_by_links, "depends_on_ref"),
        blocking=_build_dep_list(task.blocking_links, "task_ref"),
        properties=_build_properties_dict(task),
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
    artifact_count_subq = (
        select(func.count(Artifact.id))
        .where(Artifact.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("artifact_count")
    )

    query = (
        select(Task, artifact_count_subq, LAST_AI_MSG_SUBQUERY)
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

    return [task_to_list_response(row[0], artifact_count=row[1], last_ai_message=row[2], plot_key=plot.key) for row in rows]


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
    artifact_count_subq = (
        select(func.count(Artifact.id))
        .where(Artifact.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("artifact_count")
    )

    query = (
        select(Task, artifact_count_subq, Plot.name.label("plot_name"), Plot.key.label("plot_key"))
        .join(Plot, Task.plot_id == Plot.id)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(Task.trashed_at.is_(None), *_plot_access_filter(auth.user_id))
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
            properties=_build_properties_dict(task),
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

    # Snapshot original fields for memory capture
    original_snapshot = {
        "title": task.title,
        "description": task.description,
        "priority": _extract_priority(task),
        "status": task.status,
        "ai_generated": task.ai_generated,
    }

    # Pop priority from update_data — handled through property system
    priority_value = update_data.pop("priority", None)
    priority_was_set = "priority" in data.model_fields_set

    for field, value in update_data.items():
        setattr(task, field, value)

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
        changed_fields=set(update_data.keys()),
    )

    # Route priority through property system
    if priority_was_set:
        if priority_value:
            await set_priority_property_value(db=auth.db, task_id=task.id, plot_id=task.plot_id, priority_value=priority_value)
        else:
            await clear_priority_property_value(db=auth.db, task_id=task.id, plot_id=task.plot_id)

    # Cascade due_date changes to dependent tasks
    if "due_date" in update_data and task.due_date and old_due_date:
        from app.services.dependency_cascade import cascade_due_date_change
        await cascade_due_date_change(auth.db, task, old_due_date, task.due_date)

    # Detect status change for conditional event
    status_changed = "status" in update_data

    await auth.db.commit()
    await auth.db.refresh(task)

    # Emit domain events
    plot = await auth.db.get(Plot, task.plot_id)
    plot_info = {"id": str(task.plot_id), "name": plot.name if plot else ""}
    task_info = {"id": str(task.id), "title": task.title, "status": str(task.status)}

    await emit_event(
        db=auth.db, event_type="task.updated", plot_id=task.plot_id,
        task_id=task.id, user_id=auth.user_id,
        payload={"task": task_info, "plot": plot_info, "changed_fields": list(update_data.keys())},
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
        stored = await capture_task_edit(
            db=auth.db, user_id=auth.user_id, plot_id=task.plot_id,
            original_data=original_snapshot, updated_data=update_data,
        )
        if stored > 0:
            await auth.db.commit()
    except Exception:
        pass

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
    artifact_count_subq = (
        select(func.count(Artifact.id))
        .where(Artifact.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("artifact_count")
    )

    query = (
        select(Task, artifact_count_subq)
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
    task.trashed_at = datetime.now(timezone.utc)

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

@router.get("/tasks/{task_id}/activities", response_model=List[TaskActivityResponse])
async def list_task_activities(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
):
    """List activities for a task."""
    result = await auth.db.execute(
        select(TaskActivity)
        .where(TaskActivity.task_id == task.id)
        .order_by(TaskActivity.created_at.desc())
    )
    activities = result.scalars().all()

    return [
        TaskActivityResponse(
            id=a.id,
            task_id=a.task_id,
            user_id=a.user_id,
            activity_type=a.activity_type,
            description=a.description,
            old_value=a.old_value,
            new_value=a.new_value,
            metadata=a.extra_data or {},
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in activities
    ]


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

    # Circular dependency check via DFS
    # Load all edges for the plot and check if depends_on_id can reach task_id
    all_deps = await auth.db.execute(
        select(TaskDependency.task_id, TaskDependency.depends_on_id)
        .join(Task, TaskDependency.task_id == Task.id)
        .where(Task.plot_id == task.plot_id)
    )
    # Build adjacency: depends_on_id -> [task_ids that depend on it]
    # We want to check: starting from task.id, following depends_on edges, can we reach depends_on_id?
    # Actually we need: starting from depends_on_id, following blocked_by edges, can we reach task_id?
    # Graph: task_id -> depends_on_id means "task_id is blocked by depends_on_id"
    # If we add task_id blocked by depends_on_id, we need to check:
    # does depends_on_id eventually depend on task_id? (cycle)
    adjacency: dict[UUID, list[UUID]] = {}
    for row in all_deps.all():
        adjacency.setdefault(row[0], []).append(row[1])

    # DFS from depends_on_id following blocked-by edges
    visited: set[UUID] = set()
    stack = [data.depends_on_id]
    while stack:
        current = stack.pop()
        if current == task.id:
            raise HTTPException(status_code=400, detail="Adding this dependency would create a cycle")
        if current in visited:
            continue
        visited.add(current)
        stack.extend(adjacency.get(current, []))

    # Create dependency
    dep = TaskDependency(task_id=task.id, depends_on_id=data.depends_on_id)
    auth.db.add(dep)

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

    await auth.db.delete(dep)
    await auth.db.commit()
