"""GenerationJob model - tracks batch artifact generation jobs."""
from sqlalchemy import Column, String, Integer, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class GenerationJob(BaseModel):
    """Tracks a batch artifact generation job for a plot."""

    __tablename__ = "generation_jobs"

    # Identity
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Status: pending | running | completed | cancelled | failed
    status = Column(String(20), nullable=False, default="pending")

    # Progress counters (updated via atomic SQL increments)
    total_artifacts = Column(Integer, nullable=False, default=0)
    completed_artifacts = Column(Integer, nullable=False, default=0)
    failed_artifacts = Column(Integer, nullable=False, default=0)

    # Cancellation flag — checked cooperatively by the background worker
    cancel_requested = Column(Boolean, nullable=False, default=False)

    # Lifecycle timestamps
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    # Heartbeat — updated every 30s by the background worker
    last_heartbeat_at = Column(DateTime(timezone=True), nullable=True)

    # Post-generation task status — what to set on tasks after their artifacts complete
    # Values: "review" | "done" | null (no change)
    post_generation_status = Column(String(20), nullable=True)

    # Error info
    error = Column(String(500), nullable=True)

    # Audit log — append-only JSONB array of timestamped state transitions
    state_log = Column(json_type, default=lambda: [])

    # Relationships
    plot = relationship("Plot")
    artifacts = relationship("Artifact", back_populates="generation_job")
