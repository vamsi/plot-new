"""Workspace schemas."""
from typing import Optional
from pydantic import Field
from app.schemas.base import BaseSchema, BaseResponseSchema


class WorkspaceCreate(BaseSchema):
    """Schema for creating a workspace."""

    name: str = Field(..., min_length=1, max_length=255)
    slug: Optional[str] = Field(None, min_length=1, max_length=100, pattern=r"^[a-z0-9-]+$")
    description: Optional[str] = None
    is_public: bool = False


class WorkspaceUpdate(BaseSchema):
    """Schema for updating a workspace."""

    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    logo_url: Optional[str] = None
    is_public: Optional[bool] = None
    settings: Optional[dict] = None


class WorkspaceResponse(BaseResponseSchema):
    """Workspace response schema."""

    name: str
    slug: str
    description: Optional[str]
    logo_url: Optional[str]
    is_public: bool
    settings: dict


class WorkspaceListResponse(BaseResponseSchema):
    """Workspace list item response."""

    name: str
    slug: str
    description: Optional[str]
    logo_url: Optional[str]
    is_public: bool
    plot_count: int = 0
