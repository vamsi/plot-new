"""
Task Endpoints
==============
All task operations. Plot-first architecture.
"""

from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.task import Task, TaskActivity
from app.models.attachment import Attachment
from app.models.plot import Plot
from app.models.property_value import PropertyValue
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.multi_select_value import MultiSelectValue
from app.models.enum import TaskStatus, PropertyType
from app.endpoints.dependencies import PlotDep, PlotWriteDep, TaskDep, TaskWriteDep
from app.schemas import (
    TaskCreate,
    TaskUpdate,
    TaskResponse,
    TaskListResponse,
    TaskActivityResponse,
)
from app.services.events import emit_event

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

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


def task_to_response(task: Task) -> TaskResponse:
    return TaskResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        phase_id=task.phase_id,
        order=task.order,
        start_day=task.start_day,
        end_day=task.end_day,
        due_date=task.due_date,
        budget=task.budget,
        actual_cost=task.actual_cost,
        slate=task.slate,
        ai_generated=task.ai_generated or False,
        ai_suggestions=task.ai_suggestions or {},
        tags=task.tags or [],
        is_done=task.is_done or False,
        trashed_at=task.trashed_at,
        plot_id=task.plot_id,
        assigned_to_id=task.assigned_to_id,
        parent_task_id=task.parent_task_id,
        dependency_ids=[dep.id for dep in task.dependencies] if task.dependencies else [],
        properties=_build_properties_dict(task),
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


def task_to_list_response(task: Task, attachment_count: int = 0) -> TaskListResponse:
    return TaskListResponse(
        id=task.id,
        title=task.title,
        status=task.status,
        priority=task.priority,
        phase_id=task.phase_id,
        order=task.order,
        budget=task.budget,
        due_date=task.due_date,
        is_done=task.is_done or False,
        trashed_at=task.trashed_at,
        ai_suggestions=task.ai_suggestions or {},
        assigned_to_id=task.assigned_to_id,
        dependency_count=len(task.dependencies) if task.dependencies else 0,
        attachment_count=attachment_count,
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
    status_filter: Optional[TaskStatus] = Query(None, alias="status"),
    phase_id: Optional[str] = Query(None),
    limit: Optional[int] = Query(None, ge=1),
    offset: int = Query(0, ge=0),
):
    """List all tasks in a plot."""
    attachment_count_subq = (
        select(func.count(Attachment.id))
        .where(Attachment.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("attachment_count")
    )

    query = (
        select(Task, attachment_count_subq)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(Task.plot_id == plot.id, Task.trashed_at.is_(None))
    )
    if status_filter:
        query = query.where(Task.status == status_filter)
    if phase_id:
        query = query.where(Task.phase_id == phase_id)

    query = query.order_by(Task.phase_id, Task.order).offset(offset)
    if limit is not None:
        query = query.limit(limit)
    result = await auth.db.execute(query)
    rows = result.all()

    return [task_to_list_response(row[0], attachment_count=row[1]) for row in rows]


@router.post("/plots/{plot_id}/tasks", response_model=TaskResponse, status_code=201)
async def create_task(
    data: TaskCreate,
    plot: PlotWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new task in the plot."""
    task = Task(
        title=data.title,
        description=data.description,
        status=data.status or "todo",
        priority=data.priority or "medium",
        phase_id=data.phase_id,
        order=data.order or 0,
        start_day=data.start_day,
        end_day=data.end_day,
        due_date=data.due_date,
        budget=data.budget,
        tags=data.tags or [],
        plot_id=plot.id,
        assigned_to_id=data.assigned_to_id,
        parent_task_id=data.parent_task_id,
        created_by_id=auth.user_id,
        ai_generated=False,
        is_done=False,
    )
    auth.db.add(task)
    await auth.db.flush()

    # Dual-write: if phase_id is set, also create a PropertyValue
    if data.phase_id:
        result = await auth.db.execute(
            select(PropertyDefinition).where(
                PropertyDefinition.plot_id == plot.id,
                PropertyDefinition.system_key == "phase",
            )
        )
        phase_prop = result.scalar_one_or_none()
        if phase_prop:
            pv = PropertyValue(
                task_id=task.id,
                property_id=phase_prop.id,
                value_option_id=data.phase_id,
            )
            auth.db.add(pv)

    # Increment plot.total_tasks
    plot.total_tasks = (plot.total_tasks or 0) + 1

    await auth.db.commit()

    # Re-fetch with dependencies and property values eagerly loaded
    result = await auth.db.execute(
        select(Task)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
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

    return task_to_response(task)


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
    was_done = task.is_done
    update_data = data.model_dump(exclude_unset=True)

    # Sync is_done <-> status
    if "is_done" in update_data:
        if update_data["is_done"]:
            update_data["status"] = TaskStatus.DONE
        elif task.status == TaskStatus.DONE:
            update_data["status"] = TaskStatus.TODO
    elif "status" in update_data:
        update_data["is_done"] = (update_data["status"] == TaskStatus.DONE)

    # Track phase_id change for dual-write
    phase_id_changed = "phase_id" in update_data
    new_phase_id = update_data.get("phase_id")

    for field, value in update_data.items():
        setattr(task, field, value)

    # Update plot.completed_tasks if is_done changed
    if was_done != task.is_done:
        plot = await auth.db.get(Plot, task.plot_id)
        if plot:
            plot.completed_tasks = max(0, (plot.completed_tasks or 0) + (1 if task.is_done else -1))

    # Dual-write: sync phase_id change to PropertyValue
    if phase_id_changed:
        result = await auth.db.execute(
            select(PropertyDefinition).where(
                PropertyDefinition.plot_id == task.plot_id,
                PropertyDefinition.system_key == "phase",
            )
        )
        phase_prop = result.scalar_one_or_none()
        if phase_prop:
            result = await auth.db.execute(
                select(PropertyValue).where(
                    PropertyValue.task_id == task.id,
                    PropertyValue.property_id == phase_prop.id,
                )
            )
            pv = result.scalar_one_or_none()
            if new_phase_id:
                if pv:
                    pv.value_option_id = new_phase_id
                else:
                    pv = PropertyValue(
                        task_id=task.id,
                        property_id=phase_prop.id,
                        value_option_id=new_phase_id,
                    )
                    auth.db.add(pv)
            else:
                if pv:
                    await auth.db.delete(pv)

    # Detect status change for conditional event
    status_changed = "status" in update_data
    old_status = was_done  # approximate — was_done tracks the done flag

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
        if task.is_done:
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
    attachment_count_subq = (
        select(func.count(Attachment.id))
        .where(Attachment.task_id == Task.id)
        .correlate(Task)
        .scalar_subquery()
        .label("attachment_count")
    )

    query = (
        select(Task, attachment_count_subq)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(Task.plot_id == plot.id, Task.trashed_at.isnot(None))
        .order_by(Task.trashed_at.desc())
    )
    result = await auth.db.execute(query)
    rows = result.all()

    return [task_to_list_response(row[0], attachment_count=row[1]) for row in rows]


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
        if task.is_done:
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
        if task.is_done:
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
