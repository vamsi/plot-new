"""SpaceSection model - optional sub-grouping within a space."""
from sqlalchemy import Column, String, Integer, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class SpaceSection(BaseModel):
    """SpaceSection model - an optional section within a space for grouping plots."""

    __tablename__ = "space_sections"
    __table_args__ = (
        Index("ix_space_sections_space_id", "space_id"),
    )

    name = Column(String(255), nullable=False)
    position = Column(Integer, default=0, nullable=False)

    # Parent space
    space_id = Column(uuid_fk_type, ForeignKey("spaces.id", ondelete="CASCADE"), nullable=False)

    # Relationships
    space = relationship("Space", back_populates="sections")
    space_plots = relationship("SpacePlot", back_populates="section")
