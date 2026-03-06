"""
Task Dependency Graph
=====================
Cycle detection and graph utilities for task dependencies.
"""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.task import Task, TaskDependency


async def would_create_cycle(
    db: AsyncSession,
    plot_id: UUID,
    task_id: UUID,
    depends_on_id: UUID,
) -> bool:
    """Check if adding task_id -> depends_on_id would create a cycle.

    Loads all dependency edges for the plot once, then runs DFS from
    depends_on_id following blocked-by edges to see if it reaches task_id.
    """
    result = await db.execute(
        select(TaskDependency.task_id, TaskDependency.depends_on_id)
        .join(Task, TaskDependency.task_id == Task.id)
        .where(Task.plot_id == plot_id)
    )

    adjacency: dict[UUID, list[UUID]] = {}
    for row in result.all():
        adjacency.setdefault(row[0], []).append(row[1])

    visited: set[UUID] = set()
    stack = [depends_on_id]
    while stack:
        current = stack.pop()
        if current == task_id:
            return True
        if current in visited:
            continue
        visited.add(current)
        stack.extend(adjacency.get(current, []))

    return False
