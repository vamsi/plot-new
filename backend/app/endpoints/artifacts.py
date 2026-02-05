"""
Artifact Endpoints
==================
All artifact operations. Workspace prefix added at registration.
"""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.artifact import Artifact
from app.endpoints.dependencies import CardDep, CardWriteDep, ArtifactDep, ArtifactWriteDep
from app.schemas import (
    ArtifactCreate,
    ArtifactUpdate,
    ArtifactResponse,
    ArtifactListResponse,
    ArtifactGenerateRequest,
)

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def artifact_to_response(artifact: Artifact) -> ArtifactResponse:
    return ArtifactResponse(
        id=artifact.id,
        card_id=artifact.card_id,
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
        type_label=artifact.type_label,
        type_color=artifact.type_color,
        icon=artifact.icon,
        is_generated=artifact.is_generated,
        is_suggested=artifact.is_suggested,
        created_at=artifact.created_at,
        updated_at=artifact.updated_at,
    )


# =============================================================================
# LIST / CREATE (under card)
# =============================================================================

@router.get("/cards/{card_id}/artifacts", response_model=List[ArtifactListResponse])
async def list_artifacts(
    card: CardDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all artifacts for a card."""
    result = await workspace.db.execute(
        select(Artifact)
        .where(Artifact.card_id == card.id)
        .order_by(Artifact.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    artifacts = result.scalars().all()

    return [artifact_to_list_response(a) for a in artifacts]


@router.post("/cards/{card_id}/artifacts", response_model=ArtifactResponse, status_code=201)
async def create_artifact(
    data: ArtifactCreate,
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Create a new artifact for the card."""
    artifact = Artifact(
        card_id=card.id,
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
        created_by_id=workspace.user_id,
    )
    workspace.db.add(artifact)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(artifact)

    return artifact_to_response(artifact)


@router.post("/cards/{card_id}/artifacts/generate", response_model=ArtifactResponse, status_code=201)
async def generate_artifact(
    data: ArtifactGenerateRequest,
    card: CardWriteDep,  # Auto-validated + write permission
):
    """Generate an artifact using AI."""
    # TODO: Implement AI artifact generation
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="AI artifact generation not implemented yet"
    )


# =============================================================================
# GET / UPDATE / DELETE (by artifact_id)
# =============================================================================

@router.get("/artifacts/{artifact_id}", response_model=ArtifactResponse)
async def get_artifact(artifact: ArtifactDep):  # Auto-validated
    """Get artifact by ID."""
    return artifact_to_response(artifact)


@router.patch("/artifacts/{artifact_id}", response_model=ArtifactResponse)
async def update_artifact(
    data: ArtifactUpdate,
    artifact: ArtifactWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Update an artifact."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(artifact, field, value)

    await workspace.db.commit()
    await workspace.db.refresh(artifact)
    return artifact_to_response(artifact)


@router.delete("/artifacts/{artifact_id}", status_code=204)
async def delete_artifact(
    artifact: ArtifactWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Delete an artifact."""
    await workspace.db.delete(artifact)
    await workspace.db.commit()


@router.post("/artifacts/{artifact_id}/copy", response_model=ArtifactResponse, status_code=201)
async def copy_artifact(
    target_card_id: UUID,
    artifact: ArtifactWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Copy an artifact to another card in the same workspace."""
    # Verify target card belongs to the same workspace
    from app.models.card import Card
    from app.models.plan import Plan

    result = await workspace.db.execute(
        select(Card)
        .join(Plan, Card.plan_id == Plan.id)
        .where(
            Card.id == target_card_id,
            Plan.workspace_id == workspace.workspace_id,
        )
    )
    target_card = result.scalar_one_or_none()
    if not target_card:
        raise HTTPException(status_code=404, detail="Target card not found")

    # Create copy
    copy = Artifact(
        card_id=target_card_id,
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
        created_by_id=workspace.user_id,
    )
    workspace.db.add(copy)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(copy)

    return artifact_to_response(copy)
