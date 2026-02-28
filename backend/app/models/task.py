"""Task model - a task/item within a plot."""
from sqlalchemy import Column, Date, DateTime, String, Text, Integer, Boolean, ForeignKey, Enum, Index, UniqueConstraint  # noqa: F401 - Enum still used by TaskActivity
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import ActivityType


class Task(BaseModel):
    """Task model - represents a task or item in a plot."""

    __tablename__ = "tasks"
    __table_args__ = (
        Index("ix_tasks_plot_phase_order", "plot_id", "phase_id", "order"),
    )

    # Basic info
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)

    # Status and priority
    status = Column(String(30), default="todo", nullable=False)
    priority = Column(String(20), default="medium", nullable=False)

    # Phase and ordering
    phase_id = Column(uuid_fk_type, ForeignKey("phases.id", ondelete="SET NULL"), nullable=True, index=True)
    order = Column(Integer, default=0)

    # Timeline
    start_date = Column(Date, nullable=True)
    due_date = Column(Date, nullable=True)

    # Done toggle
    is_done = Column(Boolean, default=False, nullable=False, index=True)

    # AI-generated content
    ai_generated = Column(Boolean, default=False)
    ai_suggestions = Column(json_type, default=lambda: {})

    # Soft-delete
    trashed_at = Column(DateTime(timezone=True), nullable=True, index=True)

    # Settings
    settings = Column(json_type, default=lambda: {})

    # Foreign keys (all indexed for query performance)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_to_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    parent_task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plot = relationship("Plot", back_populates="tasks")
    phase = relationship("Phase", back_populates="tasks")
    assigned_to = relationship("User", foreign_keys=[assigned_to_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    parent_task = relationship("Task", remote_side="Task.id", foreign_keys=[parent_task_id], backref="sub_tasks")

    activities = relationship("TaskActivity", back_populates="task", lazy="dynamic", cascade="all, delete-orphan")
    threads = relationship("Thread", back_populates="task", lazy="dynamic", cascade="all, delete-orphan")
    artifacts = relationship("Artifact", back_populates="task", lazy="dynamic", cascade="all, delete-orphan")
    property_values = relationship("PropertyValue", back_populates="task", cascade="all, delete-orphan", lazy="selectin")
    multi_select_values = relationship("MultiSelectValue", back_populates="task", cascade="all, delete-orphan", lazy="selectin")

    # Dependencies (many-to-many)
    dependencies = relationship(
        "Task",
        secondary="task_dependencies",
        primaryjoin="Task.id == TaskDependency.task_id",
        secondaryjoin="Task.id == TaskDependency.depends_on_id",
        backref="dependents",
        overlaps="blocked_by_links,blocking_links,task_ref,depends_on_ref",
    )

    # Explicit link relationships for richer loading (includes TaskDependency.id)
    blocked_by_links = relationship(
        "TaskDependency", foreign_keys="TaskDependency.task_id",
        cascade="all, delete-orphan", lazy="selectin",
        overlaps="dependencies,dependents,task_ref,depends_on_ref",
    )
    blocking_links = relationship(
        "TaskDependency", foreign_keys="TaskDependency.depends_on_id",
        cascade="all, delete-orphan", lazy="selectin",
        overlaps="dependencies,dependents,task_ref,depends_on_ref",
    )


class TaskDependency(BaseModel):
    """Association table for task dependencies."""

    __tablename__ = "task_dependencies"
    __table_args__ = (
        UniqueConstraint('task_id', 'depends_on_id', name='uq_task_dependency'),
    )

    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    depends_on_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)

    # Relationships to load related task data
    task_ref = relationship("Task", foreign_keys=[task_id], overlaps="blocked_by_links,blocking_links,dependencies,dependents")
    depends_on_ref = relationship("Task", foreign_keys=[depends_on_id], overlaps="blocked_by_links,blocking_links,dependencies,dependents")


class TaskActivity(BaseModel):
    """Activity log for a task."""

    __tablename__ = "task_activities"

    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    activity_type = Column(Enum(ActivityType), nullable=False)
    description = Column(Text, nullable=True)
    old_value = Column(json_type, nullable=True)
    new_value = Column(json_type, nullable=True)
    extra_data = Column(json_type, default=lambda: {})

    # Relationships
    task = relationship("Task", back_populates="activities")
    user = relationship("User")
