"""SpacePlot model - many-to-many join between spaces and plots."""
from sqlalchemy import Column, Integer, ForeignKey, UniqueConstraint, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class SpacePlot(BaseModel):
    """SpacePlot model - joins a plot into a space, optionally into a section."""

    __tablename__ = "space_plots"
    __table_args__ = (
        UniqueConstraint("space_id", "plot_id", name="uq_space_plot"),
        Index("ix_space_plots_space_id", "space_id"),
        Index("ix_space_plots_plot_id", "plot_id"),
        Index("ix_space_plots_section_id", "section_id"),
    )

    space_id = Column(uuid_fk_type, ForeignKey("spaces.id", ondelete="CASCADE"), nullable=False)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False)
    section_id = Column(uuid_fk_type, ForeignKey("space_sections.id", ondelete="SET NULL"), nullable=True)
    position = Column(Integer, default=0, nullable=False)

    # Relationships
    space = relationship("Space", back_populates="space_plots")
    plot = relationship("Plot")
    section = relationship("SpaceSection", back_populates="space_plots")
