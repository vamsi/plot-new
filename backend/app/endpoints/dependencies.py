"""
Resource Dependencies
=====================
Dependency injection for plot-scoped resources.

These dependencies automatically validate that the authenticated user
has access to the resource (owner or collaborator).

Usage:
    @router.get("/tasks/{task_id}")
    async def get_task(task: TaskDep):
        return task  # Already validated

    @router.patch("/tasks/{task_id}")
    async def update_task(task: TaskWriteDep, data: TaskUpdate):
        # task validated + write permission checked
        ...
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Path
from sqlalchemy import select, or_
from sqlalchemy.orm import selectinload, joinedload
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_context import AuthContext, require_auth
from app.models.plot import Plot
from app.models.task import Task, TaskDependency
from app.models.thread import Thread
from app.models.artifact import Artifact
from app.models.generation_job import GenerationJob
from app.models.plot_collaborator import PlotCollaborator
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.select_option import SelectOption
from app.models.integration_instance import IntegrationInstance
from app.models.enum import CollaboratorRole


# Reusable eager-load options for Task queries
TASK_EAGER_OPTIONS = (
    joinedload(Task.plot),
    selectinload(Task.dependencies),
    selectinload(Task.property_values).selectinload(PropertyValue.option),
    selectinload(Task.property_values).selectinload(PropertyValue.property_definition),
    selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
    selectinload(Task.blocked_by_links).selectinload(TaskDependency.depends_on_ref),
    selectinload(Task.blocking_links).selectinload(TaskDependency.task_ref),
)


# =============================================================================
# RESOLVERS: UUID or key/slug
# =============================================================================

def _try_uuid(value: str) -> UUID | None:
    """Try to parse a string as UUID, return None on failure."""
    try:
        return UUID(value)
    except (ValueError, AttributeError):
        return None


async def _resolve_plot_id(plot_ref: str, db: AsyncSession) -> UUID:
    """Resolve a plot reference (UUID or key) to a plot UUID."""
    uid = _try_uuid(plot_ref)
    if uid is not None:
        return uid
    # Try as plot key (case-insensitive)
    result = await db.execute(
        select(Plot.id).where(Plot.key == plot_ref.upper())
    )
    pid = result.scalar_one_or_none()
    if pid is None:
        raise HTTPException(status_code=404, detail="Plot not found")
    return pid


async def _resolve_task_id(task_ref: str, db: AsyncSession) -> UUID:
    """Resolve a task reference (UUID or 'KEY-N' format) to a task UUID."""
    uid = _try_uuid(task_ref)
    if uid is not None:
        return uid
    # Try 'KEY-N' format (e.g., 'MC-1')
    if "-" in task_ref:
        parts = task_ref.rsplit("-", 1)
        if len(parts) == 2:
            plot_key = parts[0].upper()
            try:
                seq_num = int(parts[1])
            except ValueError:
                raise HTTPException(status_code=404, detail="Task not found")
            result = await db.execute(
                select(Task.id)
                .join(Plot, Task.plot_id == Plot.id)
                .where(Plot.key == plot_key, Task.sequence_number == seq_num)
            )
            tid = result.scalar_one_or_none()
            if tid is None:
                raise HTTPException(status_code=404, detail="Task not found")
            return tid
    raise HTTPException(status_code=404, detail="Task not found")


# =============================================================================
# PLOT ACCESS FILTERS
# =============================================================================

def _plot_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR collaborator."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id
            )
        ),
    )]


def _plot_write_filter(user_id: UUID) -> list:
    """Same but requires owner or EDITOR collaborator."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id,
                PlotCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
    )]


# =============================================================================
# PLOT DEPENDENCIES
# =============================================================================

async def _get_plot(
    plot_id: str = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plot:
    """Validate user has access to plot. Accepts UUID or plot key."""
    resolved_id = await _resolve_plot_id(plot_id, auth.db)
    result = await auth.db.execute(
        select(Plot).where(
            Plot.id == resolved_id,
            *_plot_access_filter(auth.user_id),
        ).options(
            selectinload(Plot.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    plot = result.scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    return plot


async def _get_plot_write(
    plot_id: str = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plot:
    """Validate user has write access to plot. Accepts UUID or plot key."""
    resolved_id = await _resolve_plot_id(plot_id, auth.db)
    result = await auth.db.execute(
        select(Plot).where(
            Plot.id == resolved_id,
            *_plot_write_filter(auth.user_id),
        ).options(
            selectinload(Plot.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    plot = result.scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    return plot


PlotDep = Annotated[Plot, Depends(_get_plot)]
PlotWriteDep = Annotated[Plot, Depends(_get_plot_write)]


# =============================================================================
# TASK DEPENDENCIES
# =============================================================================

async def _get_task(
    task_id: str = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Task:
    """Validate task belongs to an accessible plot. Accepts UUID or 'KEY-N' format."""
    resolved_id = await _resolve_task_id(task_id, auth.db)
    result = await auth.db.execute(
        select(Task)
        .join(Plot, Task.plot_id == Plot.id)
        .options(*TASK_EAGER_OPTIONS)
        .where(
            Task.id == resolved_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    task = result.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


async def _get_task_write(
    task_id: str = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Task:
    """Validate task belongs to writable plot. Accepts UUID or 'KEY-N' format."""
    resolved_id = await _resolve_task_id(task_id, auth.db)
    result = await auth.db.execute(
        select(Task)
        .join(Plot, Task.plot_id == Plot.id)
        .options(*TASK_EAGER_OPTIONS)
        .where(
            Task.id == resolved_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    task = result.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


TaskDep = Annotated[Task, Depends(_get_task)]
TaskWriteDep = Annotated[Task, Depends(_get_task_write)]


# =============================================================================
# THREAD DEPENDENCIES
# =============================================================================

async def _get_thread(
    thread_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Thread:
    """Validate thread belongs to an accessible plot."""
    result = await auth.db.execute(
        select(Thread)
        .outerjoin(Task, Thread.task_id == Task.id)
        .join(
            Plot,
            or_(
                Plot.id == Task.plot_id,
                Plot.id == Thread.plot_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


async def _get_thread_write(
    thread_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Thread:
    """Validate thread belongs to writable plot."""
    result = await auth.db.execute(
        select(Thread)
        .outerjoin(Task, Thread.task_id == Task.id)
        .join(
            Plot,
            or_(
                Plot.id == Task.plot_id,
                Plot.id == Thread.plot_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


ThreadDep = Annotated[Thread, Depends(_get_thread)]
ThreadWriteDep = Annotated[Thread, Depends(_get_thread_write)]


# =============================================================================
# ARTIFACT DEPENDENCIES
# =============================================================================

async def _get_artifact(
    artifact_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Artifact:
    """Validate artifact belongs to an accessible plot."""
    result = await auth.db.execute(
        select(Artifact)
        .join(Task, Artifact.task_id == Task.id)
        .join(Plot, Task.plot_id == Plot.id)
        .where(
            Artifact.id == artifact_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    artifact = result.scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=404, detail="Artifact not found")
    return artifact


async def _get_artifact_write(
    artifact_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Artifact:
    """Validate artifact belongs to writable plot."""
    result = await auth.db.execute(
        select(Artifact)
        .join(Task, Artifact.task_id == Task.id)
        .join(Plot, Task.plot_id == Plot.id)
        .where(
            Artifact.id == artifact_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    artifact = result.scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=404, detail="Artifact not found")
    return artifact


ArtifactDep = Annotated[Artifact, Depends(_get_artifact)]
ArtifactWriteDep = Annotated[Artifact, Depends(_get_artifact_write)]


# =============================================================================
# PLOT COLLABORATOR DEPENDENCIES
# =============================================================================

async def _get_plot_collaborator(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlotCollaborator:
    """Validate collaborator belongs to an accessible plot."""
    result = await auth.db.execute(
        select(PlotCollaborator)
        .join(Plot, PlotCollaborator.plot_id == Plot.id)
        .where(
            PlotCollaborator.id == collaborator_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


async def _get_plot_collaborator_write(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlotCollaborator:
    """Validate collaborator belongs to writable plot."""
    result = await auth.db.execute(
        select(PlotCollaborator)
        .join(Plot, PlotCollaborator.plot_id == Plot.id)
        .where(
            PlotCollaborator.id == collaborator_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


PlotCollaboratorDep = Annotated[PlotCollaborator, Depends(_get_plot_collaborator)]
PlotCollaboratorWriteDep = Annotated[PlotCollaborator, Depends(_get_plot_collaborator_write)]


# =============================================================================
# PROPERTY DEFINITION DEPENDENCIES
# =============================================================================

async def _get_property_def(
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PropertyDefinition:
    """Validate property definition belongs to an accessible plot."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .join(Plot, PropertyDefinition.plot_id == Plot.id)
        .where(
            PropertyDefinition.id == property_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found")
    return prop_def


async def _get_property_def_write(
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PropertyDefinition:
    """Validate property definition belongs to writable plot."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .join(Plot, PropertyDefinition.plot_id == Plot.id)
        .where(
            PropertyDefinition.id == property_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found")
    return prop_def


PropertyDefDep = Annotated[PropertyDefinition, Depends(_get_property_def)]
PropertyDefWriteDep = Annotated[PropertyDefinition, Depends(_get_property_def_write)]


# =============================================================================
# COMPOUND: PROPERTY DEFINITION FOR A TASK (validates same plot)
# =============================================================================

async def _get_property_for_task(
    task: Task = Depends(_get_task_write),
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> tuple[Task, PropertyDefinition]:
    """Validate property belongs to the same plot as the task. Returns (task, prop_def)."""
    result = await auth.db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.id == property_id,
            PropertyDefinition.plot_id == task.plot_id,
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found for this plot")
    return task, prop_def


PropertyDefForTaskDep = Annotated[tuple[Task, PropertyDefinition], Depends(_get_property_for_task)]


# =============================================================================
# SELECT OPTION DEPENDENCIES
# =============================================================================

async def _get_select_option(
    option_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> SelectOption:
    """Validate select option belongs to an accessible plot."""
    result = await auth.db.execute(
        select(SelectOption)
        .join(PropertyDefinition, SelectOption.property_id == PropertyDefinition.id)
        .join(Plot, PropertyDefinition.plot_id == Plot.id)
        .where(
            SelectOption.id == option_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    option = result.scalar_one_or_none()
    if not option:
        raise HTTPException(status_code=404, detail="Option not found")
    return option


async def _get_select_option_write(
    option_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> SelectOption:
    """Validate select option belongs to writable plot."""
    result = await auth.db.execute(
        select(SelectOption)
        .join(PropertyDefinition, SelectOption.property_id == PropertyDefinition.id)
        .join(Plot, PropertyDefinition.plot_id == Plot.id)
        .where(
            SelectOption.id == option_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    option = result.scalar_one_or_none()
    if not option:
        raise HTTPException(status_code=404, detail="Option not found")
    return option


SelectOptionDep = Annotated[SelectOption, Depends(_get_select_option)]
SelectOptionWriteDep = Annotated[SelectOption, Depends(_get_select_option_write)]


# =============================================================================
# INTEGRATION INSTANCE DEPENDENCIES
# =============================================================================

async def _get_integration_instance(
    instance_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> IntegrationInstance:
    """Validate integration instance belongs to the authenticated user."""
    result = await auth.db.execute(
        select(IntegrationInstance).where(
            IntegrationInstance.id == instance_id,
            IntegrationInstance.user_id == auth.user_id,
        )
    )
    instance = result.scalar_one_or_none()
    if not instance:
        raise HTTPException(status_code=404, detail="Integration instance not found")
    return instance


IntegrationInstanceDep = Annotated[IntegrationInstance, Depends(_get_integration_instance)]


# =============================================================================
# GENERATION JOB DEPENDENCIES
# =============================================================================

async def _get_generation_job(
    job_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> GenerationJob:
    """Validate generation job belongs to the authenticated user."""
    result = await auth.db.execute(
        select(GenerationJob).where(
            GenerationJob.id == job_id,
            GenerationJob.created_by_id == auth.user_id,
        )
    )
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Generation job not found")
    return job


GenerationJobDep = Annotated[GenerationJob, Depends(_get_generation_job)]


# =============================================================================
# CREDIT CHECK DEPENDENCY
# =============================================================================


def require_credits(operation: str):
    """FastAPI dependency factory. Returns 402 if user can't afford the operation.

    Import is deferred to avoid circular dependency (credits → pricing → models).
    """
    from app.services.credits import check_credits, InsufficientCreditsError

    async def _check(auth: AuthContext = Depends(require_auth)) -> None:
        try:
            await check_credits(auth.db, auth.user_id, operation)
        except InsufficientCreditsError as e:
            raise HTTPException(
                status_code=402,
                detail={
                    "error": "insufficient_credits",
                    "required": e.required,
                    "available": e.available,
                },
            )

    return Depends(_check)
