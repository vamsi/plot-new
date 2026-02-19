"""Plot collaborator schemas."""
from typing import Optional
from uuid import UUID
from pydantic import EmailStr, Field
from app.schemas.base import BaseSchema, BaseResponseSchema


class CollaboratorAdd(BaseSchema):
    """Schema for adding a collaborator to a plot."""
    email: EmailStr
    role: str = Field(default="editor", pattern=r"^(editor|viewer)$")


class CollaboratorUpdate(BaseSchema):
    """Schema for updating a collaborator's role."""
    role: str = Field(..., pattern=r"^(editor|viewer)$")


class CollaboratorUserInfo(BaseSchema):
    """User info embedded in collaborator responses."""
    id: UUID
    email: str
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None


class CollaboratorResponse(BaseResponseSchema):
    """Collaborator response schema."""
    plot_id: UUID
    user_id: Optional[UUID] = None
    email: str
    role: str
    added_by_id: Optional[UUID] = None
    is_pending: bool
    user: Optional[CollaboratorUserInfo] = None
