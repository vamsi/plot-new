"""Phase model - a phase/stage within a plot."""
from sqlalchemy import (
    Column, String, Text, Integer, Float, ForeignKey,
    Index, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class Phase(BaseModel):
    """Phase model - represents a stage/phase in a plot."""

    __tablename__ = "phases"
    __table_args__ = (
        UniqueConstraint("plot_id", "slug", name="uq_phase_plot_slug"),
        Index("ix_phases_plot_order", "plot_id", "order"),
    )

    # Identity
    name = Column(String(150), nullable=False)
    slug = Column(String(80), nullable=False)

    # Core fields
    description = Column(Text, nullable=True)
    order = Column(Integer, default=0, nullable=False)

    # Visual
    color = Column(String(7), nullable=True)  # Hex color
    icon = Column(String(50), nullable=True)

    # Temporal
    weeks_label = Column(String(50), nullable=True)  # e.g. "Month 12-10"

    # Status / progress
    status = Column(String(20), default="active", nullable=False)
    progress_pct = Column(Float, nullable=True)

    # Metadata JSONB (flexible key-value store)
    meta = Column(json_type, nullable=True)

    # Foreign keys
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plot = relationship("Plot", back_populates="phases")
    tasks = relationship("Task", back_populates="phase", lazy="dynamic")
    created_by = relationship("User", foreign_keys=[created_by_id])

    @property
    def task_count(self) -> int:
        return self.tasks.count() if self.tasks else 0

    @property
    def completed_task_count(self) -> int:
        return self.tasks.filter_by(status="done").count() if self.tasks else 0

    @property
    def completion_pct(self) -> float:
        total = self.task_count
        if total == 0:
            return 0.0
        return round(self.completed_task_count / total * 100, 1)

