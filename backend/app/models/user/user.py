"""User model."""
from sqlalchemy import Column, String, Boolean, ForeignKey, Enum
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.models.enum import WorkspaceRole
from app.core.config import settings

# Determine column type based on database
if settings.DATABASE_URL.startswith("sqlite"):
    uuid_fk_type = String(36)
else:
    from sqlalchemy.dialects.postgresql import UUID
    uuid_fk_type = UUID(as_uuid=True)


class User(BaseModel):
    """User model."""

    __tablename__ = "users"

    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=True, index=True)  # Nullable for passwordless
    full_name = Column(String(255), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    hashed_password = Column(String(255), nullable=True)  # Nullable for passwordless auth
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    is_onboarded = Column(Boolean, default=False)

    # Onboarding profile data
    role = Column(String(100), nullable=True)  # e.g., "founder", "developer", "designer"
    company = Column(String(255), nullable=True)
    company_size = Column(String(50), nullable=True)  # e.g., "solo", "2-10", "11-50"
    use_case = Column(String(100), nullable=True)  # e.g., "personal", "startup", "enterprise"
    referral_source = Column(String(100), nullable=True)  # How they heard about us

    # Relationships
    workspaces = relationship("UserWorkspace", back_populates="user", lazy="dynamic")
    owned_workspaces = relationship("Workspace", back_populates="owner", lazy="dynamic")


class UserWorkspace(BaseModel):
    """Association table for users and workspaces."""

    __tablename__ = "user_workspaces"

    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(uuid_fk_type, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(Enum(WorkspaceRole), default=WorkspaceRole.MEMBER, nullable=False)

    # Relationships
    user = relationship("User", back_populates="workspaces")
    workspace = relationship("Workspace", back_populates="members")
