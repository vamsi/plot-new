"""Plan model - a project plan within a workspace."""
from sqlalchemy import Column, Date, String, Text, Integer, Boolean, ForeignKey, Index, Numeric, JSON, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.core.config import settings as app_settings

# Determine column types based on database
_is_sqlite = app_settings.DATABASE_URL.startswith("sqlite")

if _is_sqlite:
    uuid_fk_type = String(36)
    json_type = JSON
    # SQLite doesn't support ARRAY, use JSON instead
    array_type = JSON
else:
    from sqlalchemy.dialects.postgresql import UUID, JSONB, ARRAY
    uuid_fk_type = UUID(as_uuid=True)
    json_type = JSONB
    array_type = ARRAY(String)


class Plan(BaseModel):
    """Plan model - contains cards/tasks organized in phases."""

    __tablename__ = "plans"
    __table_args__ = (
        UniqueConstraint('workspace_id', 'slug', name='uq_plan_workspace_slug'),
        Index('ix_plans_workspace_lifecycle', 'workspace_id', 'lifecycle'),
        Index('ix_plans_workspace_favorite', 'workspace_id', 'is_favorite'),
    )

    # Basic info
    name = Column(String(255), nullable=False)
    slug = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=True)
    goal = Column(Text, nullable=True)  # Original user prompt for AI-generated plans
    intent = Column(String(20), nullable=True, index=True)
    status = Column(String(20), default="active", nullable=False, index=True)
    cover_image_url = Column(String(500), nullable=True)

    # Plan metadata
    total_budget = Column(Numeric(12, 2), nullable=True)
    currency = Column(String(3), default="USD")
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)
    duration_days = Column(Integer, nullable=True)

    # Plan score & AI insights
    plan_score = Column(Integer, nullable=True)  # 0-100
    ai_insights = Column(json_type, nullable=True)  # AI-generated insights and recommendations
    risks = Column(json_type, nullable=True)  # List of identified risks

    # Phases configuration
    phases = Column(json_type, nullable=True)  # Custom phase definitions

    # Lifecycle: active | completed | archived
    lifecycle = Column(String(20), default="active", nullable=False, index=True)

    # Settings
    is_public = Column(Boolean, default=False, nullable=False)
    is_template = Column(Boolean, default=False, nullable=False)
    is_favorite = Column(Boolean, default=False, nullable=False)
    settings = Column(json_type, nullable=True)
    tags = Column(json_type, nullable=True)  # Use JSON for compatibility

    # Counters (denormalized for performance)
    total_cards = Column(Integer, default=0)
    completed_cards = Column(Integer, default=0)

    # Foreign keys (indexed for query performance)
    workspace_id = Column(uuid_fk_type, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    forked_from_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    workspace = relationship("Workspace", back_populates="plans")
    created_by = relationship("User", foreign_keys=[created_by_id])
    forked_from = relationship("Plan", remote_side="Plan.id", foreign_keys=[forked_from_id])
    cards = relationship("Card", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")
    shares = relationship("PlanShare", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")


class PlanPhaseConfig(BaseModel):
    """Custom phase configuration for a plan."""

    __tablename__ = "plan_phases"

    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    slug = Column(String(50), nullable=False)
    color = Column(String(7), nullable=True)  # Hex color
    order = Column(Integer, default=0)
    description = Column(Text, nullable=True)
    weeks_label = Column(String(50), nullable=True)  # e.g., "Month 12-10"

    # Relationships
    plan = relationship("Plan")
