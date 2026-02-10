"""Phase model - a phase/stage within a plan."""
from sqlalchemy import (
    Column, Date, String, Text, Integer, Boolean, Float, ForeignKey,
    Index, Numeric, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.core.config import settings as app_settings

# Determine column types based on database
_is_sqlite = app_settings.DATABASE_URL.startswith("sqlite")

if _is_sqlite:
    from sqlalchemy import JSON
    uuid_fk_type = String(36)
    json_type = JSON
else:
    from sqlalchemy.dialects.postgresql import UUID, JSONB
    uuid_fk_type = UUID(as_uuid=True)
    json_type = JSONB


class Phase(BaseModel):
    """Phase model - represents a stage/phase in a plan."""

    __tablename__ = "phases"
    __table_args__ = (
        UniqueConstraint("plan_id", "slug", name="uq_phase_plan_slug"),
        Index("ix_phases_plan_order", "plan_id", "order"),
    )

    # Identity
    name = Column(String(150), nullable=False)
    slug = Column(String(80), nullable=False)

    # Core fields
    description = Column(Text, nullable=True)
    phase_type = Column(String(30), nullable=True)  # e.g. "sprint", "milestone", "module"
    order = Column(Integer, default=0, nullable=False)

    # Visual
    color = Column(String(7), nullable=True)  # Hex color
    icon = Column(String(50), nullable=True)

    # Temporal
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)
    duration_days = Column(Integer, nullable=True)
    weeks_label = Column(String(50), nullable=True)  # e.g. "Month 12-10"

    # Budget
    budget = Column(Numeric(12, 2), nullable=True)
    currency = Column(String(3), nullable=True)

    # Status / progress
    status = Column(String(20), default="active", nullable=False)
    progress_pct = Column(Float, nullable=True)

    # Location
    location = Column(String(255), nullable=True)
    location_lat = Column(Float, nullable=True)
    location_lng = Column(Float, nullable=True)

    # Routine
    recurrence = Column(String(50), nullable=True)  # e.g. "daily", "weekly"
    time_of_day = Column(String(20), nullable=True)  # e.g. "morning", "09:00"

    # Curriculum
    skill_level = Column(String(20), nullable=True)  # e.g. "beginner", "intermediate"
    learning_outcomes = Column(json_type, nullable=True)

    # Metadata JSONB (flexible key-value store)
    meta = Column(json_type, nullable=True)

    # Foreign keys
    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plan = relationship("Plan", back_populates="phases")
    cards = relationship("Card", back_populates="phase", lazy="dynamic")
    created_by = relationship("User", foreign_keys=[created_by_id])

    @property
    def card_count(self) -> int:
        return self.cards.count() if self.cards else 0

    @property
    def completed_card_count(self) -> int:
        from app.models.enum import CardStatus
        return self.cards.filter_by(status=CardStatus.DONE).count() if self.cards else 0

    @property
    def completion_pct(self) -> float:
        total = self.card_count
        if total == 0:
            return 0.0
        return round(self.completed_card_count / total * 100, 1)

    @property
    def budget_remaining(self):
        if self.budget is None:
            return None
        used = sum(c.budget or 0 for c in self.cards.all())
        return self.budget - used

    @property
    def budget_utilization_pct(self) -> float | None:
        if self.budget is None or self.budget == 0:
            return None
        used = sum(c.budget or 0 for c in self.cards.all())
        return round(float(used / self.budget * 100), 1)
