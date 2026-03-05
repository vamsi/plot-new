"""WebhookDelivery model - outbound delivery log with retry tracking."""
from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class WebhookDelivery(BaseModel):
    """Outbound webhook delivery log with retry tracking."""

    __tablename__ = "webhook_deliveries"
    __table_args__ = (
        Index("ix_delivery_status_retry", "status", "next_retry_at"),
        Index("ix_delivery_instance_created", "instance_id", "created_at"),
    )

    event_id = Column(uuid_fk_type, ForeignKey("domain_events.id", ondelete="CASCADE"), nullable=False, index=True)
    instance_id = Column(uuid_fk_type, ForeignKey("integration_instances.id", ondelete="CASCADE"), nullable=False, index=True)

    url = Column(String(2000), nullable=False)
    method = Column(String(10), nullable=False, default="POST")
    request_body = Column(json_type, nullable=True)
    response_status_code = Column(Integer, nullable=True)
    response_body = Column(Text, nullable=True)  # First 4KB

    status = Column(String(20), nullable=False, default="pending")  # pending, success, failed, retrying
    attempt_count = Column(Integer, default=0, nullable=False)
    max_attempts = Column(Integer, default=5, nullable=False)
    next_retry_at = Column(DateTime(timezone=True), nullable=True)
    duration_ms = Column(Integer, nullable=True)

    # Relationships
    event = relationship("DomainEvent", back_populates="deliveries")
    instance = relationship("IntegrationInstance", back_populates="deliveries")
