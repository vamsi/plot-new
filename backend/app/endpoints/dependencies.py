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
from app.models.task_comment import TaskComment
from app.models.custom_agent import CustomAgent
from app.models.plot_run import PlotRun, RunStep
from app.models.enum import CollaboratorRole
from app.models.space import Space
from app.models.space_section import SpaceSection
from app.models.space_plot import SpacePlot
from app.models.space_collaborator import SpaceCollaborator

from app.lib.eager_loading import TASK_FULL, plot_property_options

# Re-export for backward compat (existing imports from this module)
TASK_EAGER_OPTIONS = TASK_FULL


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

def plot_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR collaborator OR has access via a space."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id
            )
        ),
        # Derived access: plot is in a space the user owns or collaborates on
        Plot.id.in_(
            select(SpacePlot.plot_id)
            .join(Space, SpacePlot.space_id == Space.id)
            .where(or_(
                Space.created_by_id == user_id,
                Space.id.in_(
                    select(SpaceCollaborator.space_id)
                    .where(SpaceCollaborator.user_id == user_id)
                ),
            ))
        ),
    )]


def plot_write_filter(user_id: UUID) -> list:
    """Same but requires owner, EDITOR collaborator, or space-derived EDITOR access."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(
            select(PlotCollaborator.plot_id).where(
                PlotCollaborator.user_id == user_id,
                PlotCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
        # Derived write access: space owner or EDITOR space collaborator
        Plot.id.in_(
            select(SpacePlot.plot_id)
            .join(Space, SpacePlot.space_id == Space.id)
            .where(or_(
                Space.created_by_id == user_id,
                Space.id.in_(
                    select(SpaceCollaborator.space_id)
                    .where(
                        SpaceCollaborator.user_id == user_id,
                        SpaceCollaborator.role == CollaboratorRole.EDITOR,
                    )
                ),
            ))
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
            *plot_access_filter(auth.user_id),
        ).options(*plot_property_options())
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
            *plot_write_filter(auth.user_id),
        ).options(*plot_property_options())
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
            *plot_access_filter(auth.user_id),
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
            *plot_write_filter(auth.user_id),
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
            *plot_access_filter(auth.user_id),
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
            *plot_write_filter(auth.user_id),
        )
    )
    thread = result.scalar_one_or_none()
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    return thread


ThreadDep = Annotated[Thread, Depends(_get_thread)]
ThreadWriteDep = Annotated[Thread, Depends(_get_thread_write)]


# =============================================================================
# GENERIC RESOURCE DEPENDENCY FACTORY
# =============================================================================

def _make_dep_pair(
    model,
    *,
    join_chain: list[tuple],
    param_name: str,
    not_found_msg: str,
    eager_options: tuple = (),
):
    """Create a (read, write) pair of dependency functions for a plot-scoped resource."""

    async def _get_read(
        resource_id: UUID = Path(..., alias=param_name),
        auth: AuthContext = Depends(require_auth),
    ):
        query = select(model)
        for join_target, on_clause in join_chain:
            query = query.join(join_target, on_clause)
        if eager_options:
            query = query.options(*eager_options)
        query = query.where(model.id == resource_id, *plot_access_filter(auth.user_id))
        result = await auth.db.execute(query)
        obj = result.scalar_one_or_none()
        if not obj:
            raise HTTPException(status_code=404, detail=not_found_msg)
        return obj

    async def _get_write(
        resource_id: UUID = Path(..., alias=param_name),
        auth: AuthContext = Depends(require_auth),
    ):
        query = select(model)
        for join_target, on_clause in join_chain:
            query = query.join(join_target, on_clause)
        if eager_options:
            query = query.options(*eager_options)
        query = query.where(model.id == resource_id, *plot_write_filter(auth.user_id))
        result = await auth.db.execute(query)
        obj = result.scalar_one_or_none()
        if not obj:
            raise HTTPException(status_code=404, detail=not_found_msg)
        return obj

    return _get_read, _get_write


# ── Artifact ──

_get_artifact, _get_artifact_write = _make_dep_pair(
    Artifact,
    join_chain=[
        (Task, Artifact.task_id == Task.id),
        (Plot, Task.plot_id == Plot.id),
    ],
    param_name="artifact_id",
    not_found_msg="Artifact not found",
)

ArtifactDep = Annotated[Artifact, Depends(_get_artifact)]
ArtifactWriteDep = Annotated[Artifact, Depends(_get_artifact_write)]


# ── Plot Collaborator ──

_get_plot_collaborator, _get_plot_collaborator_write = _make_dep_pair(
    PlotCollaborator,
    join_chain=[
        (Plot, PlotCollaborator.plot_id == Plot.id),
    ],
    param_name="collaborator_id",
    not_found_msg="Collaborator not found",
)

PlotCollaboratorDep = Annotated[PlotCollaborator, Depends(_get_plot_collaborator)]
PlotCollaboratorWriteDep = Annotated[PlotCollaborator, Depends(_get_plot_collaborator_write)]


# ── Property Definition ──

_get_property_def, _get_property_def_write = _make_dep_pair(
    PropertyDefinition,
    join_chain=[
        (Plot, PropertyDefinition.plot_id == Plot.id),
    ],
    param_name="property_id",
    not_found_msg="Property not found",
)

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


# ── Select Option ──

_get_select_option, _get_select_option_write = _make_dep_pair(
    SelectOption,
    join_chain=[
        (PropertyDefinition, SelectOption.property_id == PropertyDefinition.id),
        (Plot, PropertyDefinition.plot_id == Plot.id),
    ],
    param_name="option_id",
    not_found_msg="Option not found",
)

SelectOptionDep = Annotated[SelectOption, Depends(_get_select_option)]
SelectOptionWriteDep = Annotated[SelectOption, Depends(_get_select_option_write)]


# ── Task Comment ──

_get_comment, _get_comment_write = _make_dep_pair(
    TaskComment,
    join_chain=[
        (Task, TaskComment.task_id == Task.id),
        (Plot, Task.plot_id == Plot.id),
    ],
    param_name="comment_id",
    not_found_msg="Comment not found",
)

CommentDep = Annotated[TaskComment, Depends(_get_comment)]
CommentWriteDep = Annotated[TaskComment, Depends(_get_comment_write)]


# =============================================================================
# CUSTOM AGENT DEPENDENCIES (user-owned)
# =============================================================================

async def _get_agent(
    agent_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> CustomAgent:
    """Validate user owns the agent or has access to one of its plots."""
    result = await auth.db.execute(
        select(CustomAgent).where(CustomAgent.id == agent_id)
    )
    agent = result.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    # Owner always has access
    if agent.created_by_id == auth.user_id:
        return agent
    # If scoped to plots, check if user has access to any of them (single query)
    plot_uuids = [UUID(str(pid)) for pid in (agent.plot_ids or [])]
    if plot_uuids:
        plot_result = await auth.db.execute(
            select(Plot.id).where(
                Plot.id.in_(plot_uuids), *plot_access_filter(auth.user_id)
            ).limit(1)
        )
        if plot_result.scalar_one_or_none():
            return agent
    raise HTTPException(status_code=404, detail="Agent not found")


async def _get_agent_write(
    agent_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> CustomAgent:
    """Validate user owns the agent (only owner can write)."""
    result = await auth.db.execute(
        select(CustomAgent).where(
            CustomAgent.id == agent_id,
            CustomAgent.created_by_id == auth.user_id,
        )
    )
    agent = result.scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return agent


AgentDep = Annotated[CustomAgent, Depends(_get_agent)]
AgentWriteDep = Annotated[CustomAgent, Depends(_get_agent_write)]


# =============================================================================
# PENDING ACTION DEPENDENCIES (agent owner only)
# =============================================================================

async def _get_pending_action_write(
    action_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
):
    """Validate user owns the agent that created this pending action."""
    from app.models.agent_pending_action import AgentPendingAction
    result = await auth.db.execute(
        select(AgentPendingAction)
        .join(CustomAgent, AgentPendingAction.agent_id == CustomAgent.id)
        .where(
            AgentPendingAction.id == action_id,
            CustomAgent.created_by_id == auth.user_id,
        )
    )
    action = result.scalar_one_or_none()
    if not action:
        raise HTTPException(status_code=404, detail="Pending action not found")
    return action


PendingActionWriteDep = Annotated["AgentPendingAction", Depends(_get_pending_action_write)]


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


# =============================================================================
# SPACE ACCESS FILTERS
# =============================================================================

def _space_access_filter(user_id: UUID) -> list:
    """WHERE clauses: user is owner OR space collaborator."""
    return [or_(
        Space.created_by_id == user_id,
        Space.id.in_(
            select(SpaceCollaborator.space_id).where(
                SpaceCollaborator.user_id == user_id
            )
        ),
    )]


def _space_write_filter(user_id: UUID) -> list:
    """Same but requires owner or EDITOR space collaborator."""
    return [or_(
        Space.created_by_id == user_id,
        Space.id.in_(
            select(SpaceCollaborator.space_id).where(
                SpaceCollaborator.user_id == user_id,
                SpaceCollaborator.role == CollaboratorRole.EDITOR,
            )
        ),
    )]


# =============================================================================
# SPACE DEPENDENCIES
# =============================================================================

async def _get_space(
    space_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Space:
    """Validate user has access to space."""
    result = await auth.db.execute(
        select(Space).where(
            Space.id == space_id,
            *_space_access_filter(auth.user_id),
        )
    )
    space = result.scalar_one_or_none()
    if not space:
        raise HTTPException(status_code=404, detail="Space not found")
    return space


async def _get_space_write(
    space_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> Space:
    """Validate user has write access to space."""
    result = await auth.db.execute(
        select(Space).where(
            Space.id == space_id,
            *_space_write_filter(auth.user_id),
        )
    )
    space = result.scalar_one_or_none()
    if not space:
        raise HTTPException(status_code=404, detail="Space not found")
    return space


SpaceDep = Annotated[Space, Depends(_get_space)]
SpaceWriteDep = Annotated[Space, Depends(_get_space_write)]


# ── Space Section ──

async def _get_space_section(
    section_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> SpaceSection:
    """Validate section belongs to an accessible space."""
    result = await auth.db.execute(
        select(SpaceSection)
        .join(Space, SpaceSection.space_id == Space.id)
        .where(
            SpaceSection.id == section_id,
            *_space_access_filter(auth.user_id),
        )
    )
    section = result.scalar_one_or_none()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    return section


async def _get_space_section_write(
    section_id: UUID = Path(...),
    auth: AuthContext = Depends(require_auth),
) -> SpaceSection:
    """Validate section belongs to a writable space."""
    result = await auth.db.execute(
        select(SpaceSection)
        .join(Space, SpaceSection.space_id == Space.id)
        .where(
            SpaceSection.id == section_id,
            *_space_write_filter(auth.user_id),
        )
    )
    section = result.scalar_one_or_none()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    return section


SpaceSectionDep = Annotated[SpaceSection, Depends(_get_space_section)]
SpaceSectionWriteDep = Annotated[SpaceSection, Depends(_get_space_section_write)]


# ── Space Collaborator ──

async def _get_space_collaborator(
    collaborator_id: UUID = Path(..., alias="collaborator_id"),
    auth: AuthContext = Depends(require_auth),
) -> SpaceCollaborator:
    """Validate space collaborator belongs to an accessible space."""
    result = await auth.db.execute(
        select(SpaceCollaborator)
        .join(Space, SpaceCollaborator.space_id == Space.id)
        .where(
            SpaceCollaborator.id == collaborator_id,
            *_space_access_filter(auth.user_id),
        )
    )
    collab = result.scalar_one_or_none()
    if not collab:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collab


async def _get_space_collaborator_write(
    collaborator_id: UUID = Path(..., alias="collaborator_id"),
    auth: AuthContext = Depends(require_auth),
) -> SpaceCollaborator:
    """Validate space collaborator belongs to a writable space."""
    result = await auth.db.execute(
        select(SpaceCollaborator)
        .join(Space, SpaceCollaborator.space_id == Space.id)
        .where(
            SpaceCollaborator.id == collaborator_id,
            *_space_write_filter(auth.user_id),
        )
    )
    collab = result.scalar_one_or_none()
    if not collab:
        raise HTTPException(status_code=404, detail="Collaborator not found")
    return collab


SpaceCollaboratorDep = Annotated[SpaceCollaborator, Depends(_get_space_collaborator)]
SpaceCollaboratorWriteDep = Annotated[SpaceCollaborator, Depends(_get_space_collaborator_write)]


# =============================================================================
# RUN DEPENDENCIES
# =============================================================================

_get_run, _get_run_write = _make_dep_pair(
    PlotRun,
    join_chain=[
        (Plot, PlotRun.plot_id == Plot.id),
    ],
    param_name="run_id",
    not_found_msg="Run not found",
)

RunDep = Annotated[PlotRun, Depends(_get_run)]
RunWriteDep = Annotated[PlotRun, Depends(_get_run_write)]


# ── Run Step ──

_get_run_step, _get_run_step_write = _make_dep_pair(
    RunStep,
    join_chain=[
        (PlotRun, RunStep.run_id == PlotRun.id),
        (Plot, PlotRun.plot_id == Plot.id),
    ],
    param_name="step_id",
    not_found_msg="Step not found",
)

RunStepDep = Annotated[RunStep, Depends(_get_run_step)]
RunStepWriteDep = Annotated[RunStep, Depends(_get_run_step_write)]
