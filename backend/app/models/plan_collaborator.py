"""PlanCollaborator model - authenticated plan collaboration."""
from sqlalchemy import Column, String, Enum, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type
from app.models.enum import CollaboratorRole


class PlanCollaborator(BaseModel):
    """PlanCollaborator model - represents a user invited to collaborate on a plan."""

    __tablename__ = "plan_collaborators"
    __table_args__ = (
        # Partial unique indexes defined in migration 0003; declared here for awareness
        Index("uq_plan_collaborator_user", "plan_id", "user_id", unique=True, postgresql_where="user_id IS NOT NULL"),
        Index("uq_plan_collaborator_email", "plan_id", "email", unique=True, postgresql_where="email IS NOT NULL AND user_id IS NULL"),
        Index("ix_plan_collaborators_plan_id", "plan_id"),
        Index("ix_plan_collaborators_user_id", "user_id"),
        Index("ix_plan_collaborators_email", "email", postgresql_where="email IS NOT NULL AND user_id IS NULL"),
    )

    # Foreign keys
    plan_id = Column(uuid_fk_type, ForeignKey("plans.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    added_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Email — always present (for both resolved and pending invites)
    email = Column(String(255), nullable=True)

    # Role
    role = Column(
        Enum(CollaboratorRole, values_callable=lambda e: [m.value for m in e], create_type=False),
        default=CollaboratorRole.EDITOR,
        nullable=False,
    )

    # Relationships
    plan = relationship("Plan", back_populates="collaborators")
    user = relationship("User", foreign_keys=[user_id])
    added_by = relationship("User", foreign_keys=[added_by_id])
