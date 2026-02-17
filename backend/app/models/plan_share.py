"""PlanShare model - secure public sharing for plans."""
from sqlalchemy import Column, String, Boolean, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class PlanShare(BaseModel):
    """PlanShare model - represents a public share link for a plan."""

    __tablename__ = "plan_shares"

    # Share token (22 chars, 128 bits entropy via secrets.token_urlsafe(16))
    token = Column(String(32), unique=True, nullable=False, index=True)

    # Foreign key to plan
    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)

    # Share status
    is_active = Column(Boolean, default=True, nullable=False)

    # Which view IDs are shared on the public link (empty = all views)
    allowed_views = Column(JSONB, nullable=False, default=[], server_default='[]')

    # Gallery listing (opt-in to appear in /explore)
    is_listed = Column(Boolean, default=False, nullable=False, server_default='false')

    # Analytics
    view_count = Column(Integer, default=0, nullable=False)

    # Who created the share
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plan = relationship("Plan", back_populates="shares")
    created_by = relationship("User", foreign_keys=[created_by_id])
