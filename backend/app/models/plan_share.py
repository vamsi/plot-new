"""PlanShare model - secure public sharing for plans."""
from sqlalchemy import Column, String, Boolean, Integer, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.core.config import settings as app_settings

# Determine column types based on database
_is_sqlite = app_settings.DATABASE_URL.startswith("sqlite")

if _is_sqlite:
    uuid_fk_type = String(36)
else:
    from sqlalchemy.dialects.postgresql import UUID
    uuid_fk_type = UUID(as_uuid=True)


class PlanShare(BaseModel):
    """PlanShare model - represents a public share link for a plan."""

    __tablename__ = "plan_shares"

    # Share token (22 chars, 128 bits entropy via secrets.token_urlsafe(16))
    token = Column(String(32), unique=True, nullable=False, index=True)

    # Foreign key to plan
    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)

    # Share status
    is_active = Column(Boolean, default=True, nullable=False)

    # Analytics
    view_count = Column(Integer, default=0, nullable=False)

    # Who created the share
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    plan = relationship("Plan", back_populates="shares")
    created_by = relationship("User", foreign_keys=[created_by_id])
