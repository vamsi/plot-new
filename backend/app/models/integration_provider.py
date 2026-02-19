"""IntegrationProvider model - catalog of available integrations."""
from sqlalchemy import Column, String, Text, Boolean
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, json_type


class IntegrationProvider(BaseModel):
    """Catalog entry for an integration (stores the JSON manifest)."""

    __tablename__ = "integration_providers"

    slug = Column(String(80), unique=True, nullable=False, index=True)
    name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    icon_url = Column(String(500), nullable=True)
    category = Column(String(50), nullable=False, default="general")  # messaging, dev_tools, general
    manifest = Column(json_type, nullable=False, default=lambda: {})
    is_active = Column(Boolean, default=True, nullable=False)
    is_built_in = Column(Boolean, default=True, nullable=False)

    # Relationships
    instances = relationship("IntegrationInstance", back_populates="provider", lazy="dynamic")
