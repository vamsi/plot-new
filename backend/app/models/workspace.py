"""Workspace model - top level container for plans."""
from sqlalchemy import Column, String, Text, Boolean, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class Workspace(BaseModel):
    """Workspace model - contains multiple plans."""

    __tablename__ = "workspaces"

    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    logo_url = Column(String(500), nullable=True)
    is_public = Column(Boolean, default=False)
    settings = Column(json_type, default=lambda: {})

    # Owner
    owner_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Relationships
    owner = relationship("User", back_populates="owned_workspaces")
    members = relationship("UserWorkspace", back_populates="workspace", lazy="dynamic")
    plots = relationship("Plot", back_populates="workspace", lazy="dynamic", cascade="all, delete-orphan")
