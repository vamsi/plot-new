"""Plot model - a user's project."""
from sqlalchemy import Column, Date, DateTime, String, Text, Integer, Boolean, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type, array_type


class Plot(BaseModel):
    """Plot model - contains tasks organized by a primary grouping property."""

    __tablename__ = "plots"

    # Basic info
    name = Column(String(255), nullable=False)
    slug = Column(String(100), nullable=False, index=True)
    key = Column(String(10), unique=True, index=True, nullable=False)
    task_counter = Column(Integer, default=0, nullable=False)
    description = Column(Text, nullable=True)
    goal = Column(Text, nullable=True)  # Original user prompt for AI-generated plots
    intent = Column(String(20), nullable=True, index=True)
    status = Column(String(20), default="active", nullable=False, index=True)
    cover_image_url = Column(String(500), nullable=True)
    icon = Column(String(10), nullable=True)  # Unicode emoji character

    # Plot metadata
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)
    duration_days = Column(Integer, nullable=True)

    # Plot score & AI insights
    plot_score = Column(Integer, nullable=True)  # 0-100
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
    executive_summary = Column(Text, nullable=True)     # AI-generated executive summary for Plan Brief

    # Counters (denormalized for performance)
    total_tasks = Column(Integer, default=0)
    completed_tasks = Column(Integer, default=0)

    # Primary grouping property (the select property whose options serve as board columns)
    primary_property_id = Column(uuid_fk_type, ForeignKey("property_definitions.id", ondelete="SET NULL"), nullable=True)

    # Foreign keys (indexed for query performance)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    forked_from_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="SET NULL"), nullable=True, index=True)

    # Preview (try-before-signup) — anonymous generation
    preview_token = Column(String(64), nullable=True, unique=True, index=True)
    preview_expires_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    created_by = relationship("User", foreign_keys=[created_by_id])
    forked_from = relationship("Plot", remote_side="Plot.id", foreign_keys=[forked_from_id])
    primary_property = relationship("PropertyDefinition", foreign_keys=[primary_property_id])
    property_definitions = relationship("PropertyDefinition", back_populates="plot", lazy="selectin", cascade="all, delete-orphan", order_by="PropertyDefinition.order", foreign_keys="PropertyDefinition.plot_id")
    tasks = relationship("Task", back_populates="plot", lazy="dynamic", cascade="all, delete-orphan")
    threads = relationship("Thread", back_populates="plot", lazy="dynamic", cascade="all, delete-orphan")
    shares = relationship("PlotShare", back_populates="plot", lazy="dynamic", cascade="all, delete-orphan")
    collaborators = relationship("PlotCollaborator", back_populates="plot", lazy="dynamic", cascade="all, delete-orphan")
