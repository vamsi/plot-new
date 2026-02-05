"""Workspace model - top level container for plans."""
from sqlalchemy import Column, String, Text, Boolean, ForeignKey, JSON
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.core.config import settings

# Determine column type based on database
if settings.DATABASE_URL.startswith("sqlite"):
    uuid_fk_type = String(36)
    json_type = JSON
else:
    from sqlalchemy.dialects.postgresql import UUID, JSONB
    uuid_fk_type = UUID(as_uuid=True)
    json_type = JSONB


class Workspace(BaseModel):
    """Workspace model - contains multiple plans."""

    __tablename__ = "workspaces"

    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    logo_url = Column(String(500), nullable=True)
    is_public = Column(Boolean, default=False)
    settings = Column(json_type, default=dict)

    # Owner
    owner_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Relationships
    owner = relationship("User", back_populates="owned_workspaces")
    members = relationship("UserWorkspace", back_populates="workspace", lazy="dynamic")
    plans = relationship("Plan", back_populates="workspace", lazy="dynamic", cascade="all, delete-orphan")
