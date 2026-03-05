"""Artifact schemas."""
from typing import Optional
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import ArtifactType


class ArtifactCreate(BaseSchema):
    """Schema for creating an artifact."""

    title: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    artifact_type: ArtifactType
    artifact_type_key: Optional[str] = Field(None, min_length=1, max_length=100)
    content: dict
    preview_content: Optional[dict] = None
    type_label: Optional[str] = None
    type_color: Optional[str] = None
    icon: Optional[str] = None
    is_suggested: bool = False
    metadata: Optional[dict] = None


class ArtifactUpdate(BaseSchema):
    """Schema for updating an artifact."""

    title: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    content: Optional[dict] = None
    preview_content: Optional[dict] = None
    type_label: Optional[str] = None
    type_color: Optional[str] = None
    artifact_type_key: Optional[str] = Field(None, min_length=1, max_length=100)
    metadata: Optional[dict] = None


class ArtifactResponse(BaseResponseSchema):
    """Artifact response schema."""

    title: str
    description: Optional[str]
    artifact_type: ArtifactType
    artifact_type_key: str
    content: dict
    preview_content: Optional[dict]
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    is_generated: bool
    is_suggested: bool
    from_suggestion: bool = False
    suggestion_title: Optional[str] = None
    metadata: dict
    task_id: UUID
    created_by_id: Optional[UUID]
    generated_by_message_id: Optional[UUID]


class ArtifactListResponse(BaseResponseSchema):
    """Artifact list item response."""

    title: str
    description: Optional[str]
    artifact_type: ArtifactType
    artifact_type_key: str
    preview_content: Optional[dict] = None
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    is_generated: bool
    is_suggested: bool
    from_suggestion: bool = False
    suggestion_title: Optional[str] = None
    task_id: UUID


class ArtifactListWithContext(BaseResponseSchema):
    """Artifact list item with plot/task context for cross-plot listing."""

    title: str
    description: Optional[str]
    artifact_type: ArtifactType
    artifact_type_key: str
    preview_content: Optional[dict] = None
    type_label: Optional[str]
    type_color: Optional[str]
    icon: Optional[str]
    is_generated: bool
    is_suggested: bool
    from_suggestion: bool = False
    suggestion_title: Optional[str] = None
    task_id: UUID
    task_title: str
    plot_id: UUID
    plot_name: str


class ArtifactGenerateRequest(BaseSchema):
    """Schema for AI artifact generation."""

    artifact_type: ArtifactType
    prompt: Optional[str] = None  # Additional instructions
    context: Optional[dict] = None  # Additional context
