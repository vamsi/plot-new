"""
Dashboard endpoint
==================
Returns "today's focus" data from the user's active tasks.
"""

from datetime import date, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.endpoints.dependencies import _plan_access_filter
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.task import Task
from app.models.enum import TaskStatus

router = APIRouter()

PRIORITY_ORDER: dict[str, int] = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _task_to_dashboard(task: Task, plan_name: str, phase_name: str | None) -> dict:
    return {
        "id": str(task.id),
        "title": task.title,
        "plan_id": str(task.plan_id),
        "plan_name": plan_name,
        "due_date": task.due_date.isoformat() if task.due_date else None,
        "status": task.status.value,
        "priority": task.priority.value,
        "phase_name": phase_name,
    }


@router.get("/dashboard")
async def get_dashboard(
    auth: AuthContext = Depends(require_auth),
):
    """Get dashboard data for the authenticated user."""
    db = auth.db
    today = date.today()
    week_from_now = today + timedelta(days=7)
    week_ago = today - timedelta(days=7)

    # Get all active plan IDs accessible to this user
    plan_query = (
        select(Plan.id, Plan.name)
        .where(
            Plan.lifecycle == "active",
            *_plan_access_filter(auth.user_id),
        )
    )
    plan_result = await db.execute(plan_query)
    plan_rows = plan_result.all()
    plan_ids = [r[0] for r in plan_rows]
    plan_names = {r[0]: r[1] for r in plan_rows}

    if not plan_ids:
        return {
            "overdue": [],
            "due_this_week": [],
            "in_progress": [],
            "suggested_next": [],
            "recently_completed": [],
            "stats": {
                "total_active_tasks": 0,
                "completed_today": 0,
                "completed_this_week": 0,
            },
        }

    # Load all non-cancelled tasks from active plans with their phases
    tasks_query = (
        select(Task)
        .outerjoin(Phase, Task.phase_id == Phase.id)
        .where(
            Task.plan_id.in_(plan_ids),
            Task.status != TaskStatus.CANCELLED,
        )
        .options()
    )
    tasks_result = await db.execute(tasks_query)
    all_tasks = tasks_result.scalars().all()

    # Load phase names
    phase_ids = {t.phase_id for t in all_tasks if t.phase_id}
    phase_names: dict[UUID, str] = {}
    if phase_ids:
        phase_result = await db.execute(
            select(Phase.id, Phase.name).where(Phase.id.in_(phase_ids))
        )
        phase_names = {r[0]: r[1] for r in phase_result.all()}

    def to_dash(task: Task) -> dict:
        return _task_to_dashboard(
            task,
            plan_names.get(task.plan_id, ""),
            phase_names.get(task.phase_id),
        )

    # Categorize
    overdue: list[Task] = []
    due_this_week: list[Task] = []
    in_progress: list[Task] = []
    suggested_next: list[Task] = []
    recently_completed: list[Task] = []

    for task in all_tasks:
        if task.is_done:
            if task.updated_at and task.updated_at.date() >= week_ago:
                recently_completed.append(task)
            continue

        if task.status == TaskStatus.IN_PROGRESS:
            in_progress.append(task)

        if task.due_date:
            if task.due_date < today:
                overdue.append(task)
            elif task.due_date <= week_from_now:
                due_this_week.append(task)

        if task.status == TaskStatus.TODO:
            suggested_next.append(task)

    # Sort
    overdue.sort(key=lambda t: t.due_date or today)
    due_this_week.sort(key=lambda t: t.due_date or today)
    in_progress.sort(key=lambda t: PRIORITY_ORDER.get(t.priority.value, 2))
    suggested_next.sort(key=lambda t: PRIORITY_ORDER.get(t.priority.value, 2))
    recently_completed.sort(
        key=lambda t: t.updated_at or t.created_at, reverse=True
    )

    # Stats
    total_active = sum(1 for t in all_tasks if not t.is_done)
    completed_today = sum(
        1 for t in all_tasks
        if t.is_done and t.updated_at and t.updated_at.date() == today
    )
    completed_this_week = len(recently_completed)

    return {
        "overdue": [to_dash(t) for t in overdue[:10]],
        "due_this_week": [to_dash(t) for t in due_this_week[:10]],
        "in_progress": [to_dash(t) for t in in_progress[:10]],
        "suggested_next": [to_dash(t) for t in suggested_next[:10]],
        "recently_completed": [to_dash(t) for t in recently_completed[:10]],
        "stats": {
            "total_active_tasks": total_active,
            "completed_today": completed_today,
            "completed_this_week": completed_this_week,
        },
    }
