"""IntegrationCredential model - encrypted OAuth tokens / API keys."""
from sqlalchemy import Column, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class IntegrationCredential(BaseModel):
    """Encrypted OAuth tokens or API keys (1:1 with IntegrationInstance)."""

    __tablename__ = "integration_credentials"

    instance_id = Column(uuid_fk_type, ForeignKey("integration_instances.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    auth_type = Column(String(20), nullable=False, default="none")  # oauth2, api_key, none
    encrypted_data = Column(Text, nullable=True)  # Fernet-encrypted JSON blob
    token_expires_at = Column(DateTime, nullable=True)  # For OAuth refresh

    # Relationships
    instance = relationship("IntegrationInstance", back_populates="credential")
