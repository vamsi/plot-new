"""Thread and message schemas."""
from typing import Optional, List
from uuid import UUID
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema
from app.models.enum import MessageRole


class ThreadCreate(BaseSchema):
    """Schema for creating a thread."""

    title: Optional[str] = Field(None, max_length=255)
    system_prompt: Optional[str] = None
    context: Optional[dict] = None
    model: str = "gpt-4"


class ThreadUpdate(BaseSchema):
    """Schema for updating a thread."""

    title: Optional[str] = Field(None, max_length=255)
    is_active: Optional[bool] = None
    system_prompt: Optional[str] = None
    context: Optional[dict] = None
    model: Optional[str] = None


class ThreadResponse(BaseResponseSchema):
    """Thread response schema."""

    title: Optional[str]
    is_active: bool
    is_primary: bool
    model: str
    card_id: Optional[UUID] = None
    plan_id: Optional[UUID] = None
    created_by_id: Optional[UUID]
    message_count: int = 0


class MessageCreate(BaseSchema):
    """Schema for creating a message."""

    content: str = Field(..., min_length=1)
    role: MessageRole = MessageRole.USER


class MessageResponse(BaseResponseSchema):
    """Message response schema."""

    content: str
    role: MessageRole
    model: Optional[str]
    tokens_used: Optional[dict]
    attachment_ids: List[UUID]
    metadata: dict
    thread_id: UUID
    user_id: Optional[UUID]


class ChatRequest(BaseSchema):
    """Schema for chat completion request."""

    message: str = Field(..., min_length=1)
    generate_attachments: bool = True
    attachment_types: Optional[List[str]] = None  # Specific attachment types to generate


class ChatResponse(BaseSchema):
    """Schema for chat completion response."""

    message: MessageResponse
    attachments: List[dict] = []  # Generated attachments
    suggestions: List[str] = []  # Follow-up suggestions
