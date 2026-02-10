"""
Attachment Endpoints
==================
All attachment operations. Workspace prefix added at registration.
"""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import select

from app.core.workspace import WorkspaceContext, require_workspace
from app.models.attachment import Attachment
from app.endpoints.dependencies import CardDep, CardWriteDep, AttachmentDep, AttachmentWriteDep
from app.schemas import (
    AttachmentCreate,
    AttachmentUpdate,
    AttachmentResponse,
    AttachmentListResponse,
    AttachmentGenerateRequest,
)

router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def attachment_to_response(attachment: Attachment) -> AttachmentResponse:
    return AttachmentResponse(
        id=attachment.id,
        card_id=attachment.card_id,
        title=attachment.title,
        description=attachment.description,
        attachment_type=attachment.attachment_type,
        content=attachment.content,
        preview_content=attachment.preview_content,
        type_label=attachment.type_label,
        type_color=attachment.type_color,
        icon=attachment.icon,
        is_generated=attachment.is_generated,
        is_suggested=attachment.is_suggested,
        metadata=attachment.extra_data or {},
        created_by_id=attachment.created_by_id,
        generated_by_message_id=attachment.generated_by_message_id,
        created_at=attachment.created_at,
        updated_at=attachment.updated_at,
    )


def attachment_to_list_response(attachment: Attachment) -> AttachmentListResponse:
    return AttachmentListResponse(
        id=attachment.id,
        title=attachment.title,
        description=attachment.description,
        attachment_type=attachment.attachment_type,
        preview_content=attachment.preview_content,
        type_label=attachment.type_label,
        type_color=attachment.type_color,
        icon=attachment.icon,
        is_generated=attachment.is_generated,
        is_suggested=attachment.is_suggested,
        card_id=attachment.card_id,
        created_at=attachment.created_at,
        updated_at=attachment.updated_at,
    )


# =============================================================================
# LIST / CREATE (under card)
# =============================================================================

@router.get("/cards/{card_id}/attachments", response_model=List[AttachmentListResponse])
async def list_attachments(
    card: CardDep,  # Auto-validated
    workspace: WorkspaceContext = Depends(require_workspace),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """List all attachments for a card."""
    result = await workspace.db.execute(
        select(Attachment)
        .where(Attachment.card_id == card.id)
        .order_by(Attachment.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    attachments = result.scalars().all()

    return [attachment_to_list_response(a) for a in attachments]


@router.post("/cards/{card_id}/attachments", response_model=AttachmentResponse, status_code=201)
async def create_attachment(
    data: AttachmentCreate,
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Create a new attachment for the card."""
    attachment = Attachment(
        card_id=card.id,
        title=data.title,
        description=data.description,
        attachment_type=data.attachment_type,
        content=data.content,
        preview_content=data.preview_content,
        type_label=data.type_label,
        type_color=data.type_color,
        icon=data.icon,
        is_suggested=data.is_suggested,
        extra_data=data.metadata or {},
        created_by_id=workspace.user_id,
    )
    workspace.db.add(attachment)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(attachment)

    return attachment_to_response(attachment)


@router.post("/cards/{card_id}/attachments/generate", response_model=AttachmentResponse, status_code=201)
async def generate_attachment(
    data: AttachmentGenerateRequest,
    card: CardWriteDep,  # Auto-validated + write permission
):
    """Generate an attachment using AI."""
    # TODO: Implement AI attachment generation
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="AI attachment generation not implemented yet"
    )


# =============================================================================
# GET / UPDATE / DELETE (by attachment_id)
# =============================================================================

@router.get("/attachments/{attachment_id}", response_model=AttachmentResponse)
async def get_attachment(attachment: AttachmentDep):  # Auto-validated
    """Get attachment by ID."""
    return attachment_to_response(attachment)


@router.patch("/attachments/{attachment_id}", response_model=AttachmentResponse)
async def update_attachment(
    data: AttachmentUpdate,
    attachment: AttachmentWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Update an attachment."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(attachment, field, value)

    await workspace.db.commit()
    await workspace.db.refresh(attachment)
    return attachment_to_response(attachment)


@router.delete("/attachments/{attachment_id}", status_code=204)
async def delete_attachment(
    attachment: AttachmentWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Delete an attachment."""
    await workspace.db.delete(attachment)
    await workspace.db.commit()


@router.post("/attachments/{attachment_id}/copy", response_model=AttachmentResponse, status_code=201)
async def copy_attachment(
    target_card_id: UUID,
    attachment: AttachmentWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    """Copy an attachment to another card in the same workspace."""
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
    copy = Attachment(
        card_id=target_card_id,
        title=f"{attachment.title} (Copy)",
        description=attachment.description,
        attachment_type=attachment.attachment_type,
        content=attachment.content,
        preview_content=attachment.preview_content,
        type_label=attachment.type_label,
        type_color=attachment.type_color,
        icon=attachment.icon,
        is_generated=attachment.is_generated,
        is_suggested=attachment.is_suggested,
        extra_data=attachment.extra_data,
        created_by_id=workspace.user_id,
    )
    workspace.db.add(copy)
    await workspace.db.flush()
    await workspace.db.commit()
    await workspace.db.refresh(copy)

    return attachment_to_response(copy)
