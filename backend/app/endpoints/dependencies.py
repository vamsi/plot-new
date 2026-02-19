"""
Resource Dependencies
=====================
Dependency injection for plan-scoped resources.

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
from app.models.plan import Plan
from app.models.phase import Phase
from app.models.task import Task
from app.models.thread import Thread
from app.models.attachment import Attachment
from app.models.plan_collaborator import PlanCollaborator
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.select_option import SelectOption
from app.models.user import UserWorkspace
from app.models.integration_instance import IntegrationInstance
from app.models.enum import CollaboratorRole, WorkspaceRole


# =============================================================================
# PLAN ACCESS FILTERS
# =============================================================================

def _plan_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR collaborator OR space member."""
    return [or_(
        Plan.created_by_id == user_id,
        Plan.id.in_(
            select(PlanCollaborator.plan_id).where(
                PlanCollaborator.user_id == user_id
            )
        ),
        and_(
            Plan.workspace_id.isnot(None),
            Plan.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id
                )
            ),
        ),
    )]


def _plan_write_filter(user_id: UUID) -> list:
    """Same but requires owner, EDITOR collaborator, or space write role."""
    return [or_(
        Plan.created_by_id == user_id,
        Plan.id.in_(
            select(PlanCollaborator.plan_id).where(
                PlanCollaborator.user_id == user_id,
                PlanCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
        and_(
            Plan.workspace_id.isnot(None),
            Plan.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(
                    UserWorkspace.user_id == user_id,
                    UserWorkspace.role.notin_([WorkspaceRole.VIEWER]),
                )
            ),
        ),
    )]


# =============================================================================
# PLAN DEPENDENCIES
# =============================================================================

async def _get_plan(
    plan_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plan:
    """Validate user has access to plan."""
    result = await auth.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            *_plan_access_filter(auth.user_id),
        ).options(
            selectinload(Plan.phases),
            selectinload(Plan.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


async def _get_plan_write(
    plan_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Plan:
    """Validate user has write access to plan."""
    result = await auth.db.execute(
        select(Plan).where(
            Plan.id == plan_id,
            *_plan_write_filter(auth.user_id),
        ).options(
            selectinload(Plan.phases),
            selectinload(Plan.property_definitions).selectinload(PropertyDefinition.options),
        )
    )
    plan = result.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


PlanDep = Annotated[Plan, Depends(_get_plan)]
PlanWriteDep = Annotated[Plan, Depends(_get_plan_write)]


# =============================================================================
# PHASE DEPENDENCIES
# =============================================================================

async def _get_phase(
    phase_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Phase:
    """Validate phase belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate phase belongs to writable plan."""
    result = await auth.db.execute(
        select(Phase)
        .join(Plan, Phase.plan_id == Plan.id)
        .where(
            Phase.id == phase_id,
            *_plan_write_filter(auth.user_id),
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
    """Validate task belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Task)
        .join(Plan, Task.plan_id == Plan.id)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(
            Task.id == task_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate task belongs to writable plan."""
    result = await auth.db.execute(
        select(Task)
        .join(Plan, Task.plan_id == Plan.id)
        .options(
            selectinload(Task.dependencies),
            selectinload(Task.property_values).selectinload(PropertyValue.option),
            selectinload(Task.multi_select_values).selectinload(MultiSelectValue.option),
        )
        .where(
            Task.id == task_id,
            *_plan_write_filter(auth.user_id),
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
    """Validate thread belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Thread)
        .outerjoin(Task, Thread.task_id == Task.id)
        .join(
            Plan,
            or_(
                Plan.id == Task.plan_id,
                Plan.id == Thread.plan_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate thread belongs to writable plan."""
    result = await auth.db.execute(
        select(Thread)
        .outerjoin(Task, Thread.task_id == Task.id)
        .join(
            Plan,
            or_(
                Plan.id == Task.plan_id,
                Plan.id == Thread.plan_id,
            ),
        )
        .where(
            Thread.id == thread_id,
            *_plan_write_filter(auth.user_id),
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
    """Validate attachment belongs to an accessible plan."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Task, Attachment.task_id == Task.id)
        .join(Plan, Task.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate attachment belongs to writable plan."""
    result = await auth.db.execute(
        select(Attachment)
        .join(Task, Attachment.task_id == Task.id)
        .join(Plan, Task.plan_id == Plan.id)
        .where(
            Attachment.id == attachment_id,
            *_plan_write_filter(auth.user_id),
        )
    )
    attachment = result.scalar_one_or_none()
    if not attachment:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return attachment


AttachmentDep = Annotated[Attachment, Depends(_get_attachment)]
AttachmentWriteDep = Annotated[Attachment, Depends(_get_attachment_write)]


# =============================================================================
# PLAN COLLABORATOR DEPENDENCIES
# =============================================================================

async def _get_plan_collaborator(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlanCollaborator:
    """Validate collaborator belongs to an accessible plan."""
    result = await auth.db.execute(
        select(PlanCollaborator)
        .join(Plan, PlanCollaborator.plan_id == Plan.id)
        .where(
            PlanCollaborator.id == collaborator_id,
            *_plan_access_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


async def _get_plan_collaborator_write(
    collaborator_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PlanCollaborator:
    """Validate collaborator belongs to writable plan."""
    result = await auth.db.execute(
        select(PlanCollaborator)
        .join(Plan, PlanCollaborator.plan_id == Plan.id)
        .where(
            PlanCollaborator.id == collaborator_id,
            *_plan_write_filter(auth.user_id),
        )
    )
    collaborator = result.scalar_one_or_none()
    if not collaborator:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collaborator


PlanCollaboratorDep = Annotated[PlanCollaborator, Depends(_get_plan_collaborator)]
PlanCollaboratorWriteDep = Annotated[PlanCollaborator, Depends(_get_plan_collaborator_write)]


# =============================================================================
# PROPERTY DEFINITION DEPENDENCIES
# =============================================================================

async def _get_property_def(
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> PropertyDefinition:
    """Validate property definition belongs to an accessible plan."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .join(Plan, PropertyDefinition.plan_id == Plan.id)
        .where(
            PropertyDefinition.id == property_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate property definition belongs to writable plan."""
    result = await auth.db.execute(
        select(PropertyDefinition)
        .join(Plan, PropertyDefinition.plan_id == Plan.id)
        .where(
            PropertyDefinition.id == property_id,
            *_plan_write_filter(auth.user_id),
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found")
    return prop_def


PropertyDefDep = Annotated[PropertyDefinition, Depends(_get_property_def)]
PropertyDefWriteDep = Annotated[PropertyDefinition, Depends(_get_property_def_write)]


# =============================================================================
# COMPOUND: PROPERTY DEFINITION FOR A TASK (validates same plan)
# =============================================================================

async def _get_property_for_task(
    task: Task = Depends(_get_task_write),
    property_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> tuple[Task, PropertyDefinition]:
    """Validate property belongs to the same plan as the task. Returns (task, prop_def)."""
    result = await auth.db.execute(
        select(PropertyDefinition).where(
            PropertyDefinition.id == property_id,
            PropertyDefinition.plan_id == task.plan_id,
        )
    )
    prop_def = result.scalar_one_or_none()
    if not prop_def:
        raise HTTPException(status_code=404, detail="Property not found for this plan")
    return task, prop_def


PropertyDefForTaskDep = Annotated[tuple[Task, PropertyDefinition], Depends(_get_property_for_task)]


# =============================================================================
# SELECT OPTION DEPENDENCIES
# =============================================================================

async def _get_select_option(
    option_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> SelectOption:
    """Validate select option belongs to an accessible plan."""
    result = await auth.db.execute(
        select(SelectOption)
        .join(PropertyDefinition, SelectOption.property_id == PropertyDefinition.id)
        .join(Plan, PropertyDefinition.plan_id == Plan.id)
        .where(
            SelectOption.id == option_id,
            *_plan_access_filter(auth.user_id),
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
    """Validate select option belongs to writable plan."""
    result = await auth.db.execute(
        select(SelectOption)
        .join(PropertyDefinition, SelectOption.property_id == PropertyDefinition.id)
        .join(Plan, PropertyDefinition.plan_id == Plan.id)
        .where(
            SelectOption.id == option_id,
            *_plan_write_filter(auth.user_id),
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
