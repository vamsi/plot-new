"""Asset model - file uploads and media."""
from sqlalchemy import Column, String, Integer, ForeignKey, JSON
from sqlalchemy.orm import relationship

from app.models.base import BaseModel
from app.core.config import settings

# Determine column types based on database
if settings.DATABASE_URL.startswith("sqlite"):
    uuid_fk_type = String(36)
    json_type = JSON
else:
    from sqlalchemy.dialects.postgresql import UUID, JSONB
    uuid_fk_type = UUID(as_uuid=True)
    json_type = JSONB


class Asset(BaseModel):
    """Asset model - uploaded files and media."""

    __tablename__ = "assets"

    # File info
    filename = Column(String(255), nullable=False)
    original_filename = Column(String(255), nullable=False)
    file_type = Column(String(50), nullable=False)  # image, document, video, etc.
    mime_type = Column(String(100), nullable=False)
    file_size = Column(Integer, nullable=False)  # bytes

    # Storage
    storage_path = Column(String(500), nullable=False)
    url = Column(String(500), nullable=True)
    thumbnail_url = Column(String(500), nullable=True)

    # Metadata
    extra_data = Column(json_type, default=dict)  # dimensions, duration, etc.

    # Foreign keys
    workspace_id = Column(uuid_fk_type, ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True)
    uploaded_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Relationships
    workspace = relationship("Workspace")
    uploaded_by = relationship("User")
