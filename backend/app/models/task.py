"""Task model - a task/item within a plot."""
from sqlalchemy import Column, Date, DateTime, String, Text, Integer, Boolean, ForeignKey, Enum, Numeric, Index, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import TaskStatus, TaskPriority, ActivityType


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
    status = Column(Enum(TaskStatus), default=TaskStatus.TODO, nullable=False)
    priority = Column(Enum(TaskPriority), default=TaskPriority.MEDIUM, nullable=False)

    # Phase and ordering
    phase_id = Column(uuid_fk_type, ForeignKey("phases.id", ondelete="SET NULL"), nullable=True, index=True)
    order = Column(Integer, default=0)

    # Timeline
    start_day = Column(Integer, nullable=True)  # Day offset from plot start
    end_day = Column(Integer, nullable=True)
    due_date = Column(Date, nullable=True)

    # Budget
    budget = Column(Numeric(12, 2), nullable=True)
    actual_cost = Column(Numeric(12, 2), nullable=True)

    # Done toggle
    is_done = Column(Boolean, default=False, nullable=False, index=True)

    # AI-generated content
    ai_generated = Column(Boolean, default=False)
    ai_suggestions = Column(json_type, default=lambda: {})

    # Soft-delete
    trashed_at = Column(DateTime(timezone=True), nullable=True, index=True)

    # Slate (quick notes scratchpad)
    slate = Column(Text, nullable=True)

    # Settings
    settings = Column(json_type, default=lambda: {})
    tags = Column(json_type, default=lambda: [])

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
    attachments = relationship("Attachment", back_populates="task", lazy="dynamic", cascade="all, delete-orphan")
    property_values = relationship("PropertyValue", back_populates="task", cascade="all, delete-orphan", lazy="selectin")
    multi_select_values = relationship("MultiSelectValue", back_populates="task", cascade="all, delete-orphan", lazy="selectin")

    # Dependencies (many-to-many)
    dependencies = relationship(
        "Task",
        secondary="task_dependencies",
        primaryjoin="Task.id == TaskDependency.task_id",
        secondaryjoin="Task.id == TaskDependency.depends_on_id",
        backref="dependents"
    )


class TaskDependency(BaseModel):
    """Association table for task dependencies."""

    __tablename__ = "task_dependencies"
    __table_args__ = (
        UniqueConstraint('task_id', 'depends_on_id', name='uq_task_dependency'),
    )

    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    depends_on_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)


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
