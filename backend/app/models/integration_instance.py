"""IntegrationInstance model - a user's installed integration."""
from sqlalchemy import Column, String, Boolean, Integer, DateTime, ForeignKey, UniqueConstraint, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class IntegrationInstance(BaseModel):
    """A user's installed integration with config, triggers, and state."""

    __tablename__ = "integration_instances"
    __table_args__ = (
        UniqueConstraint("user_id", "provider_id", "plot_id", name="uq_instance_user_provider_plot"),
        Index("ix_instance_user_active", "user_id", "is_active"),
        Index("ix_instance_plot_active", "plot_id", "is_active"),
    )

    provider_id = Column(uuid_fk_type, ForeignKey("integration_providers.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="CASCADE"), nullable=True, index=True)  # NULL = user-level default

    config = Column(json_type, nullable=False, default=lambda: {})  # User-provided config values
    is_active = Column(Boolean, default=True, nullable=False)
    last_triggered_at = Column(DateTime, nullable=True)
    error_count = Column(Integer, default=0, nullable=False)
    last_error = Column(String(500), nullable=True)

    # Relationships
    provider = relationship("IntegrationProvider", back_populates="instances")
    user = relationship("User")
    plot = relationship("Plot")
    credential = relationship("IntegrationCredential", back_populates="instance", uselist=False, cascade="all, delete-orphan")
    deliveries = relationship("WebhookDelivery", back_populates="instance", lazy="dynamic", cascade="all, delete-orphan")
