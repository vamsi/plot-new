"""PlotRun and RunStep models — agentic run system."""
from sqlalchemy import Column, DateTime, String, Text, Integer, Boolean, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class PlotRun(BaseModel):
    """An autonomous run that generates artifacts across a plot's tasks."""

    __tablename__ = "plot_runs"

    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # pending | planning | running | paused | completed | cancelled | failed
    status = Column(String(20), nullable=False, default="pending")

    # Denormalized progress counters (updated via atomic SQL increments)
    total_steps = Column(Integer, default=0)
    completed_steps = Column(Integer, default=0)
    failed_steps = Column(Integer, default=0)

    # Append-only JSONB array: [{step_id, task_title, artifact_type, summary, completed_at}]
    shared_context = Column(json_type, default=list)

    # Snapshot of planned assignments (immutable after planning)
    run_plan = Column(json_type, default=dict)

    # Config
    max_concurrency = Column(Integer, default=5)
    auto_approve = Column(Boolean, default=False)
    cancel_requested = Column(Boolean, default=False)

    # Timestamps
    started_at = Column(DateTime(timezone=True))
    finished_at = Column(DateTime(timezone=True))
    last_heartbeat_at = Column(DateTime(timezone=True))

    error = Column(String(500))
    state_log = Column(json_type, default=list)  # [{ts, to, reason}]

    # Relationships
    plot = relationship("Plot")
    steps = relationship("RunStep", back_populates="run", cascade="all, delete-orphan")


class RunStep(BaseModel):
    """A single step in an agentic run — one artifact to generate."""

    __tablename__ = "run_steps"
    __table_args__ = (
        Index("ix_run_steps_exec_status", "run_id", "status"),
    )

    run_id = Column(uuid_fk_type, ForeignKey("plot_runs.id", ondelete="CASCADE"), nullable=False)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)

    # What to produce
    artifact_type = Column(String(100), nullable=False)       # block registry key
    artifact_title = Column(String(255), nullable=False)
    agent_role = Column(String(200))                          # e.g. "marketing strategist"
    agent_instructions = Column(Text)                         # extra instructions

    # pending | waiting | running | completed | failed | cancelled
    status = Column(String(20), default="pending")

    # JSONB array of step UUIDs this step depends on (frozen at planning time)
    depends_on_step_ids = Column(json_type, default=list)

    # Result
    artifact_id = Column(uuid_fk_type, ForeignKey("artifacts.id", ondelete="SET NULL"), index=True)
    generation_job_id = Column(uuid_fk_type, ForeignKey("generation_jobs.id", ondelete="SET NULL"))

    # Review (separate from execution status)
    review_status = Column(String(20))        # pending_review | approved | rejected
    review_feedback = Column(Text)
    reviewed_at = Column(DateTime(timezone=True))
    reviewed_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"))

    # Retry
    attempt_number = Column(Integer, default=1)
    max_attempts = Column(Integer, default=3)

    # Error
    error = Column(String(500))
    error_code = Column(String(50))

    # Timing
    started_at = Column(DateTime(timezone=True))
    finished_at = Column(DateTime(timezone=True))

    # How many shared_context entries the agent saw at dispatch time
    context_snapshot_length = Column(Integer, default=0)

    # Relationships
    run = relationship("PlotRun", back_populates="steps")
    task = relationship("Task")
    artifact = relationship("Artifact")
