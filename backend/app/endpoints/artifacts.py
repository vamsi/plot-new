"""
Artifact Endpoints
==================
All artifact operations. Plot-first architecture.
"""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import select

from app.core.auth_context import AuthContext, require_auth
from app.models.artifact import Artifact
from app.models.task import Task
from app.models.plot import Plot
from app.endpoints.dependencies import TaskDep, TaskWriteDep, ArtifactDep, ArtifactWriteDep, PlotDep, _plot_access_filter, _plot_write_filter
from app.schemas import (
    ArtifactCreate,
    ArtifactUpdate,
    ArtifactResponse,
    ArtifactListResponse,
    ArtifactListWithContext,
    ArtifactGenerateRequest,
)

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def artifact_to_response(artifact: Artifact) -> ArtifactResponse:
    return ArtifactResponse(
        id=artifact.id,
        task_id=artifact.task_id,
        title=artifact.title,
        description=artifact.description,
        artifact_type=artifact.artifact_type,
        content=artifact.content,
        preview_content=artifact.preview_content,
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        is_generated=artifact.is_generated,
        is_suggested=artifact.is_suggested,
        metadata=artifact.extra_data or {},
        created_by_id=artifact.created_by_id,
        generated_by_message_id=artifact.generated_by_message_id,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


def artifact_to_list_response(artifact: Artifact) -> ArtifactListResponse:
    return ArtifactListResponse(
        id=artifact.id,
        title=artifact.title,
        description=artifact.description,
        artifact_type=artifact.artifact_type,
        preview_content=artifact.preview_content,
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        is_generated=artifact.is_generated,
        is_suggested=artifact.is_suggested,
        task_id=artifact.task_id,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


# =============================================================================
# LIST ALL USER ARTIFACTS (cross-plot)
# =============================================================================

@router.get("/artifacts", response_model=List[ArtifactListWithContext])
async def list_user_artifacts(
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all artifacts across all plots the user can access."""
    result = await auth.db.execute(
        select(Artifact, Task.title.label("task_title"), Task.plot_id, Plot.name.label("plot_name"))
        .join(Task, Artifact.task_id == Task.id)
        .join(Plot, Task.plot_id == Plot.id)
        .where(*_plot_access_filter(auth.user_id))
        .order_by(Artifact.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    rows = result.all()

    return [
        ArtifactListWithContext(
            id=artifact.id,
            title=artifact.title,
            description=artifact.description,
            artifact_type=artifact.artifact_type,
            preview_content=artifact.preview_content,
            type_label=artifact.type_label,
            type_color=artifact.type_color,
            icon=artifact.icon,
            is_generated=artifact.is_generated,
            is_suggested=artifact.is_suggested,
            task_id=artifact.task_id,
            task_title=task_title,
            plot_id=plot_id,
            plot_name=plot_name,
            created_at=artifact.created_at,
            updated_at=artifact.updated_at,
        )
        for artifact, task_title, plot_id, plot_name in rows
    ]


# =============================================================================
# LIST ALL PLOT ARTIFACTS
# =============================================================================

@router.get("/plots/{plot_id}/artifacts", response_model=List[ArtifactListResponse])
async def list_plot_artifacts(
    plot: PlotDep,
    auth: AuthContext = Depends(require_auth),
):
    """List all artifacts across all tasks in a plot."""
    result = await auth.db.execute(
        select(Artifact)
        .join(Task, Artifact.task_id == Task.id)
        .where(Task.plot_id == plot.id)
        .order_by(Artifact.created_at.desc())
    )
    return [artifact_to_list_response(a) for a in result.scalars().all()]


# =============================================================================
# LIST / CREATE (under task)
# =============================================================================

@router.get("/tasks/{task_id}/artifacts", response_model=List[ArtifactListResponse])
async def list_artifacts(
    task: TaskDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all artifacts for a task."""
    result = await auth.db.execute(
        select(Artifact)
        .where(Artifact.task_id == task.id)
        .order_by(Artifact.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    artifacts = result.scalars().all()

    return [artifact_to_list_response(a) for a in artifacts]


@router.post("/tasks/{task_id}/artifacts", response_model=ArtifactResponse, status_code=201)
async def create_artifact(
    data: ArtifactCreate,
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Create a new artifact for the task."""
    artifact = Artifact(
        task_id=task.id,
        title=data.title,
        description=data.description,
        artifact_type=data.artifact_type,
        content=data.content,
        preview_content=data.preview_content,
        type_label=data.type_label,
        type_color=data.type_color,
        icon=data.icon,
        is_suggested=data.is_suggested,
        extra_data=data.metadata or {},
        created_by_id=auth.user_id,
    )
    auth.db.add(artifact)
    await auth.db.flush()
    await auth.db.commit()
    await auth.db.refresh(artifact)

    return artifact_to_response(artifact)


@router.post("/tasks/{task_id}/artifacts/generate", response_model=ArtifactResponse, status_code=201)
async def generate_artifact(
    data: ArtifactGenerateRequest,
    task: TaskWriteDep,
):
    """Generate an artifact using AI."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="AI artifact generation not implemented yet"
    )


# =============================================================================
# GET / UPDATE / DELETE (by artifact_id)
# =============================================================================

@router.get("/artifacts/{artifact_id}", response_model=ArtifactResponse)
async def get_artifact(artifact: ArtifactDep):
    """Get artifact by ID."""
    return artifact_to_response(artifact)


@router.patch("/artifacts/{artifact_id}", response_model=ArtifactResponse)
async def update_artifact(
    data: ArtifactUpdate,
    artifact: ArtifactWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update an artifact."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(artifact, field, value)

    await auth.db.commit()
    await auth.db.refresh(artifact)
    return artifact_to_response(artifact)


@router.delete("/artifacts/{artifact_id}", status_code=204)
async def delete_artifact(
    artifact: ArtifactWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Delete an artifact."""
    await auth.db.delete(artifact)
    await auth.db.commit()


@router.post("/artifacts/{artifact_id}/copy", response_model=ArtifactResponse, status_code=201)
async def copy_artifact(
    target_task_id: UUID,
    artifact: ArtifactWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    """Copy an artifact to another task the user has write access to."""
    result = await auth.db.execute(
        select(Task)
        .join(Plot, Task.plot_id == Plot.id)
        .where(
            Task.id == target_task_id,
            *_plot_write_filter(auth.user_id),
        )
    )
    target_task = result.scalar_one_or_none()
    if not target_task:
        raise HTTPException(status_code=404, detail="Target task not found")

    copy = Artifact(
        task_id=target_task_id,
        title=f"{artifact.title} (Copy)",
        description=artifact.description,
        artifact_type=artifact.artifact_type,
        content=artifact.content,
        preview_content=artifact.preview_content,
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        is_generated=artifact.is_generated,
        is_suggested=artifact.is_suggested,
        extra_data=artifact.extra_data,
        created_by_id=auth.user_id,
    )
    auth.db.add(copy)
    await auth.db.flush()
    await auth.db.commit()
    await auth.db.refresh(copy)

    return artifact_to_response(copy)
