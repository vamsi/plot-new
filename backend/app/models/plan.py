"""Plan model - a project plan within a workspace."""
from sqlalchemy import Column, Date, String, Text, Integer, Boolean, ForeignKey, Index, Numeric, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type, array_type


class Plan(BaseModel):
    """Plan model - contains tasks organized in phases."""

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
    icon = Column(String(10), nullable=True)  # Unicode emoji character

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

    # Lifecycle: active | completed | archived
    lifecycle = Column(String(20), default="active", nullable=False, index=True)

    # Settings
    is_public = Column(Boolean, default=False, nullable=False)
    is_template = Column(Boolean, default=False, nullable=False)
    is_favorite = Column(Boolean, default=False, nullable=False)
    settings = Column(json_type, nullable=True)
    tags = Column(json_type, nullable=True)  # Use JSON for compatibility
    views = Column(json_type, nullable=True)  # View configurations (JSONB)
    overview_blob = Column(json_type, nullable=True)  # Tiptap JSON document (source of truth)
    overview_text = Column(Text, nullable=True)       # Plain text for search
    overview_html = Column(Text, nullable=True)       # Pre-rendered HTML for display

    # Counters (denormalized for performance)
    total_tasks = Column(Integer, default=0)
    completed_tasks = Column(Integer, default=0)

    # Foreign keys (indexed for query performance)
    workspace_id = Column(uuid_fk_type, ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    forked_from_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    workspace = relationship("Workspace", back_populates="plans")
    created_by = relationship("User", foreign_keys=[created_by_id])
    forked_from = relationship("Plan", remote_side="Plan.id", foreign_keys=[forked_from_id])
    phases = relationship("Phase", back_populates="plan", lazy="selectin", cascade="all, delete-orphan", order_by="Phase.order")
    property_definitions = relationship("PropertyDefinition", back_populates="plan", lazy="selectin", cascade="all, delete-orphan", order_by="PropertyDefinition.order")
    tasks = relationship("Task", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")
    threads = relationship("Thread", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")
    shares = relationship("PlanShare", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")
    collaborators = relationship("PlanCollaborator", back_populates="plan", lazy="dynamic", cascade="all, delete-orphan")
