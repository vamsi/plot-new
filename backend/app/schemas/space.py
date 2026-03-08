"""Space schemas."""
from typing import Optional, List
from uuid import UUID
from pydantic import Field, EmailStr
from app.schemas.base import BaseSchema, BaseResponseSchema


# =============================================================================
# SPACE SCHEMAS
# =============================================================================

class SpaceCreate(BaseSchema):
    """Schema for creating a space."""
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    icon: Optional[str] = None


class SpaceUpdate(BaseSchema):
    """Schema for updating a space."""
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None
    icon: Optional[str] = None
    cover_image_url: Optional[str] = None
    settings: Optional[dict] = None


# =============================================================================
# SECTION SCHEMAS
# =============================================================================

class SectionCreate(BaseSchema):
    """Schema for creating a section within a space."""
    name: str = Field(..., min_length=1, max_length=255)
    position: Optional[int] = None


class SectionUpdate(BaseSchema):
    """Schema for updating a section."""
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    position: Optional[int] = None


class SectionReorderItem(BaseSchema):
    """Single item in a section reorder request."""
    id: UUID
    position: int


class SectionReorderRequest(BaseSchema):
    """Reorder sections within a space."""
    sections: List[SectionReorderItem]


# =============================================================================
# SPACE-PLOT MEMBERSHIP SCHEMAS
# =============================================================================

class SpacePlotAdd(BaseSchema):
    """Schema for adding a plot to a space."""
    plot_id: UUID
    section_id: Optional[UUID] = None
    position: Optional[int] = 0


class SpacePlotMove(BaseSchema):
    """Schema for moving a plot within a space (change section/position)."""
    section_id: Optional[UUID] = None
    position: Optional[int] = None


# =============================================================================
# SPACE COLLABORATOR SCHEMAS
# =============================================================================

class SpaceCollaboratorAdd(BaseSchema):
    """Schema for adding a collaborator to a space."""
    email: EmailStr
    role: str = Field(default="editor", pattern=r"^(editor|viewer)$")


class SpaceCollaboratorUpdate(BaseSchema):
    """Schema for updating a space collaborator's role."""
    role: str = Field(..., pattern=r"^(editor|viewer)$")


class SpaceCollaboratorUserInfo(BaseSchema):
    """User info embedded in space collaborator responses."""
    id: UUID
    email: str
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None


class SpaceCollaboratorResponse(BaseResponseSchema):
    """Space collaborator response schema."""
    space_id: UUID
    user_id: Optional[UUID] = None
    email: str
    role: str
    added_by_id: Optional[UUID] = None
    is_pending: bool
    user: Optional[SpaceCollaboratorUserInfo] = None


# =============================================================================
# RESPONSE SCHEMAS
# =============================================================================

class SpacePlotResponse(BaseResponseSchema):
    """A plot within a space — lightweight info."""
    plot_id: UUID
    section_id: Optional[UUID] = None
    position: int = 0
    # Plot fields
    name: str
    slug: str
    key: str
    description: Optional[str] = None
    icon: Optional[str] = None
    total_tasks: int = 0
    completed_tasks: int = 0


class SpaceSectionResponse(BaseResponseSchema):
    """Section response with its plots."""
    name: str
    position: int
    space_id: UUID
    plots: List[SpacePlotResponse] = []


class SpaceResponse(BaseResponseSchema):
    """Full space response with sections and plots."""
    name: str
    slug: str
    description: Optional[str] = None
    icon: Optional[str] = None
    cover_image_url: Optional[str] = None
    is_favorite: bool = False
    settings: Optional[dict] = None
    created_by_id: UUID
    created_by_name: Optional[str] = None
    created_by_avatar_url: Optional[str] = None
    sections: List[SpaceSectionResponse] = []
    unsectioned_plots: List[SpacePlotResponse] = []
    collaborator_count: int = 0
    plot_count: int = 0


class SpaceListResponse(BaseResponseSchema):
    """Lightweight space for list view."""
    name: str
    slug: str
    description: Optional[str] = None
    icon: Optional[str] = None
    cover_image_url: Optional[str] = None
    is_favorite: bool = False
    created_by_id: UUID
    plot_count: int = 0
    collaborator_count: int = 0
