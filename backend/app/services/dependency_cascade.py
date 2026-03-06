"""
Dependency Date Cascading
=========================
When a task's due_date shifts forward, cascade that shift to tasks blocked by it
if the new due_date would violate the constraint (blocker ends after blocked task).
"""

from datetime import timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.task import Task, TaskDependency


async def cascade_due_date_change(
    db: AsyncSession,
    changed_task: Task,
    old_due_date,
    new_due_date,
) -> list[dict]:
    """Cascade a due_date forward shift to tasks blocked by changed_task.

    Only cascades forward shifts (delta > 0). For each task that is blocked by
    changed_task where due_date <= new_due_date (constraint violated), shift
    by delta. Recurse for transitive cascades.

    Returns list of {task_id, old_due_date, new_due_date} for all cascaded tasks.
    """
    if old_due_date is None or new_due_date is None:
        return []

    delta = (new_due_date - old_due_date).days
    if delta <= 0:
        return []

    # Pre-load all dependency edges for the plot in bulk so we can traverse
    # the downstream graph without issuing one query per hop.
    all_deps_result = await db.execute(
        select(TaskDependency.depends_on_id, TaskDependency.task_id)
        .join(Task, TaskDependency.task_id == Task.id)
        .where(Task.plot_id == changed_task.plot_id)
    )
    # blocker_id -> [blocked_task_ids]
    blocker_to_blocked: dict[UUID, list[UUID]] = {}
    for blocker_id, blocked_id in all_deps_result.all():
        blocker_to_blocked.setdefault(blocker_id, []).append(blocked_id)

    # Only load tasks that are reachable from the changed task.
    reachable_task_ids: set[UUID] = set()
    frontier = list(blocker_to_blocked.get(changed_task.id, []))
    while frontier:
        current_id = frontier.pop()
        if current_id in reachable_task_ids:
            continue
        reachable_task_ids.add(current_id)
        frontier.extend(blocker_to_blocked.get(current_id, []))

    tasks_by_id: dict[UUID, Task] = {}
    if reachable_task_ids:
        all_tasks_result = await db.execute(
            select(Task).where(Task.id.in_(reachable_task_ids))
        )
        tasks_by_id = {task.id: task for task in all_tasks_result.scalars().all()}

    cascaded: list[dict] = []
    visited: set[UUID] = {changed_task.id}
    from app.services.system_properties import sync_task_columns_to_properties

    async def _cascade(blocker_id: UUID, blocker_new_due_date, shift_days: int):
        blocked_task_ids = blocker_to_blocked.get(blocker_id, [])

        for tid in blocked_task_ids:
            if tid in visited:
                continue
            visited.add(tid)

            task = tasks_by_id.get(tid)
            if not task or not task.due_date:
                continue

            # Only cascade if constraint is violated: blocked task due <= blocker new due
            if task.due_date <= blocker_new_due_date:
                old_due = task.due_date
                shift = timedelta(days=shift_days)
                task.due_date = task.due_date + shift
                if task.start_date:
                    task.start_date = task.start_date + shift
                await sync_task_columns_to_properties(
                    db=db,
                    task=task,
                    plot_id=task.plot_id,
                    changed_fields={"due_date"},
                )

                cascaded.append({
                    "task_id": str(task.id),
                    "old_due_date": str(old_due),
                    "new_due_date": str(task.due_date),
                })

                # Recurse for transitive dependencies
                await _cascade(task.id, task.due_date, shift_days)

    await _cascade(changed_task.id, new_due_date, delta)
    return cascaded
