"""Space model - a collection of plots with optional sections."""
from sqlalchemy import Column, String, Text, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class Space(BaseModel):
    """Space model - a lightweight container for grouping plots."""

    __tablename__ = "spaces"
    __table_args__ = (
        UniqueConstraint("slug", "created_by_id", name="uq_space_slug_owner"),
        Index("ix_spaces_created_by_id", "created_by_id"),
        Index("ix_spaces_slug", "slug"),
    )

    name = Column(String(255), nullable=False)
    slug = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    icon = Column(String(10), nullable=True)
    cover_image_url = Column(String(500), nullable=True)
    settings = Column(json_type, nullable=True)

    # Owner
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # Relationships
    created_by = relationship("User", foreign_keys=[created_by_id])
    sections = relationship("SpaceSection", back_populates="space", cascade="all, delete-orphan", order_by="SpaceSection.position")
    space_plots = relationship("SpacePlot", back_populates="space", cascade="all, delete-orphan")
    collaborators = relationship("SpaceCollaborator", back_populates="space", cascade="all, delete-orphan")
