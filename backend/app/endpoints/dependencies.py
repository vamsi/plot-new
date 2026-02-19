"""
Resource Dependencies
=====================
Dependency injection for plot-scoped resources.

These dependencies automatically validate that the authenticated user
has access to the resource (owner, collaborator, or space member).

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
from sqlalchemy import select, or_, and_
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.plot import Plot
from app.models.phase import Phase
from app.models.task import Task
from app.models.thread import Thread
from app.models.attachment import Attachment
from app.models.plot_collaborator import PlotCollaborator
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.select_option import SelectOption
from app.models.user import UserWorkspace
from app.models.integration_instance import IntegrationInstance
from app.models.enum import CollaboratorRole, WorkspaceRole


# =============================================================================
# PLOT ACCESS FILTERS
# =============================================================================

def _plot_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR collaborator OR space member."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id
            )
        ),
        and_(
            Plot.workspace_id.isnot(None),
            Plot.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id
                )
            ),
        ),
    )]


def _plot_write_filter(user_id: UUID) -> list:
    """Same but requires owner, EDITOR collaborator, or space write role."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id,
                PlotCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
        and_(
            Plot.workspace_id.isnot(None),
            Plot.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id,
                    UserWorkspace.role.notin_([WorkspaceRole.VIEWER]),
                )
            ),
        ),
    )]


# =============================================================================
# PLOT DEPENDENCIES
# =============================================================================

async def _get_plot(
    plot_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plot:
    """Validate user has access to plot."""
    result = await auth.db.execute(
        select(Plot).where(
            Plot.id == plot_id,
            *_plot_access_filter(auth.user_id),
        ).options(
            selectinload(Plot.phases),
            selectinload(Plot.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    plot = result.scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail="Plot not found")
    return plot


async def _get_plot_write(
    plot_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plot:
    """Validate user has write access to plot."""
    result = await auth.db.execute(
        select(Plot).where(
            Plot.id == plot_id,
            *_plot_write_filter(auth.user_id),
        ).options(
            selectinload(Plot.phases),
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
# PHASE DEPENDENCIES
# =============================================================================

async def _get_phase(
    phase_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Phase:
    """Validate phase belongs to an accessible plot."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plot, Phase.plot_id == Plot.id)
        .where(
            Phase.id == phase_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")
    return phase


async def _get_phase_write(
    phase_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Phase:
    """Validate phase belongs to writable plot."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plot, Phase.plot_id == Plot.id)
        .where(
            Phase.id == phase_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    phase = result.scalar_one_or_none()
    if not phase:
        raise HTTPException(status_code=404, detail="Phase not found")
    return phase


PhaseDep = Annotated[Phase, Depends(_get_phase)]
PhaseWriteDep = Annotated[Phase, Depends(_get_phase_write)]


# =============================================================================
# TASK DEPENDENCIES
# =============================================================================

async def _get_task(
    task_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Task:
    """Validate task belongs to an accessible plot."""
    result = await auth.db.execute(
        select(Task)
        .join(Plot, Task.plot_id == Plot.id)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(
            Task.id == task_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    task = result.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


async def _get_task_write(
    task_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Task:
    """Validate task belongs to writable plot."""
    result = await auth.db.execute(
        select(Task)
        .join(Plot, Task.plot_id == Plot.id)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(
            Task.id == task_id,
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
# ATTACHMENT DEPENDENCIES
# =============================================================================

async def _get_attachment(
    attachment_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Attachment:
    """Validate attachment belongs to an accessible plot."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Task, Attachment.task_id == Task.id)
        .join(Plot, Task.plot_id == Plot.id)
        .where(
            Attachment.id == attachment_id,
            *_plot_access_filter(auth.user_id),
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


async def _get_attachment_write(
    attachment_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Attachment:
    """Validate attachment belongs to writable plot."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Task, Attachment.task_id == Task.id)
        .join(Plot, Task.plot_id == Plot.id)
        .where(
            Attachment.id == attachment_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


AttachmentDep = Annotated[Attachment, Depends(_get_attachment)]
AttachmentWriteDep = Annotated[Attachment, Depends(_get_attachment_write)]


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
