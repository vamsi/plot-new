"""Card model - a task/item within a plan."""
from sqlalchemy import Column, Date, String, Text, Integer, Boolean, ForeignKey, Enum, Numeric, JSON, Index, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.models.enum import CardStatus, CardPriority, ActivityType
from app.core.config import settings as app_settings

# Determine column types based on database
if app_settings.DATABASE_URL.startswith("sqlite"):
    uuid_fk_type = String(36)
    json_type = JSON
else:
    from sqlalchemy.dialects.postgresql import UUID, JSONB
    uuid_fk_type = UUID(as_uuid=True)
    json_type = JSONB


class Card(BaseModel):
    """Card model - represents a task or item in a plan."""

    __tablename__ = "cards"
    __table_args__ = (
        Index("ix_cards_plan_phase_order", "plan_id", "phase_id", "order"),
    )

    # Basic info
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)

    # Status and priority
    status = Column(Enum(CardStatus), default=CardStatus.TODO, nullable=False)
    priority = Column(Enum(CardPriority), default=CardPriority.MEDIUM, nullable=False)

    # Phase and ordering
    phase_id = Column(uuid_fk_type, ForeignKey("phases.id", ondelete="SET NULL"), nullable=True, index=True)
    order = Column(Integer, default=0)

    # Timeline
    start_day = Column(Integer, nullable=True)  # Day offset from plan start
    end_day = Column(Integer, nullable=True)
    due_date = Column(Date, nullable=True)

    # Budget
    budget = Column(Numeric(12, 2), nullable=True)
    actual_cost = Column(Numeric(12, 2), nullable=True)

    # Done toggle
    is_done = Column(Boolean, default=False, nullable=False, index=True)

    # AI-generated content
    ai_generated = Column(Boolean, default=False)
    ai_suggestions = Column(json_type, default=dict)

    # Slate (quick notes scratchpad)
    slate = Column(Text, nullable=True)

    # Settings
    settings = Column(json_type, default=dict)
    tags = Column(json_type, default=list)  # Use JSON for both SQLite and PostgreSQL compatibility

    # Foreign keys (all indexed for query performance)
    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_to_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    parent_card_id = Column(uuid_fk_type, ForeignKey("cards.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plan = relationship("Plan", back_populates="cards")
    phase = relationship("Phase", back_populates="cards")
    assigned_to = relationship("User", foreign_keys=[assigned_to_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    parent_card = relationship("Card", remote_side="Card.id", foreign_keys=[parent_card_id], backref="sub_cards")

    activities = relationship("CardActivity", back_populates="card", lazy="dynamic", cascade="all, delete-orphan")
    threads = relationship("Thread", back_populates="card", lazy="dynamic", cascade="all, delete-orphan")
    attachments = relationship("Attachment", back_populates="card", lazy="dynamic", cascade="all, delete-orphan")

    # Dependencies (many-to-many)
    dependencies = relationship(
        "Card",
        secondary="card_dependencies",
        primaryjoin="Card.id == CardDependency.card_id",
        secondaryjoin="Card.id == CardDependency.depends_on_id",
        backref="dependents"
    )


class CardDependency(BaseModel):
    """Association table for card dependencies."""

    __tablename__ = "card_dependencies"
    __table_args__ = (
        UniqueConstraint('card_id', 'depends_on_id', name='uq_card_dependency'),
    )

    card_id = Column(uuid_fk_type, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)
    depends_on_id = Column(uuid_fk_type, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)


class CardActivity(BaseModel):
    """Activity log for a card."""

    __tablename__ = "card_activities"

    card_id = Column(uuid_fk_type, ForeignKey("cards.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    activity_type = Column(Enum(ActivityType), nullable=False)
    description = Column(Text, nullable=True)
    old_value = Column(json_type, nullable=True)
    new_value = Column(json_type, nullable=True)
    extra_data = Column(json_type, default=dict)

    # Relationships
    card = relationship("Card", back_populates="activities")
    user = relationship("User")
