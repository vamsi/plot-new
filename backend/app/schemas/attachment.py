"""Attachment schemas."""
from typing import Optional
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import AttachmentType


class AttachmentCreate(BaseSchema):
    """Schema for creating an attachment."""

    title: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    attachment_type: AttachmentType
    content: dict
    preview_content: Optional[dict] = None
    type_label: Optional[str] = None
    type_color: Optional[str] = None
    icon: Optional[str] = None
    is_suggested: bool = False
    metadata: Optional[dict] = None


class AttachmentUpdate(BaseSchema):
    """Schema for updating an attachment."""

    title: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    content: Optional[dict] = None
    preview_content: Optional[dict] = None
    type_label: Optional[str] = None
    type_color: Optional[str] = None
    metadata: Optional[dict] = None


class AttachmentResponse(BaseResponseSchema):
    """Attachment response schema."""

    title: str
    description: Optional[str]
    attachment_type: AttachmentType
    content: dict
    preview_content: Optional[dict]
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    is_generated: bool
    is_suggested: bool
    metadata: dict
    task_id: UUID
    created_by_id: Optional[UUID]
    generated_by_message_id: Optional[UUID]


class AttachmentListResponse(BaseResponseSchema):
    """Attachment list item response."""

    title: str
    description: Optional[str]
    attachment_type: AttachmentType
    preview_content: Optional[dict] = None
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    is_generated: bool
    is_suggested: bool
    task_id: UUID


class AttachmentGenerateRequest(BaseSchema):
    """Schema for AI attachment generation."""

    attachment_type: AttachmentType
    prompt: Optional[str] = None  # Additional instructions
    context: Optional[dict] = None  # Additional context
