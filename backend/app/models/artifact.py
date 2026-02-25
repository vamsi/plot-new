"""Artifact model - AI-generated content for tasks."""
from sqlalchemy import Column, String, Text, Boolean, ForeignKey, Enum
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import ArtifactType


class Artifact(BaseModel):
    """Artifact model - AI-generated content like spreadsheets, documents, checklists."""

    __tablename__ = "artifacts"

    # Basic info
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    artifact_type = Column(Enum(ArtifactType), nullable=False)
    # Canonical block type key (supports community/custom types beyond enum).
    artifact_type_key = Column(String(100), nullable=True)

    # Content
    content = Column(json_type, nullable=False)  # The actual artifact content
    preview_content = Column(json_type, nullable=True)  # Simplified preview data

    # Display settings
    type_label = Column(String(50), nullable=True)  # e.g., "Spreadsheet", "Email drafts"
    type_color = Column(String(7), nullable=True)  # Hex color for UI
    icon = Column(String(50), nullable=True)  # Icon identifier

    # Status
    is_generated = Column(Boolean, default=True)
    is_suggested = Column(Boolean, default=False)  # Suggested but not yet generated

    # Metadata
    extra_data = Column(json_type, default=lambda: {})

    # Foreign keys (indexed for query performance)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    generated_by_message_id = Column(uuid_fk_type, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    task = relationship("Task", back_populates="artifacts")
    created_by = relationship("User")
    generated_by_message = relationship("Message")


class ArtifactVersion(BaseModel):
    """Version history for artifacts."""

    __tablename__ = "artifact_versions"

    artifact_id = Column(uuid_fk_type, ForeignKey("artifacts.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(String(20), nullable=False)
    content = Column(json_type, nullable=False)
    change_summary = Column(Text, nullable=True)

    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    artifact = relationship("Artifact")
    created_by = relationship("User")
