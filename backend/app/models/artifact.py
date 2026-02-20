"""Attachment model - AI-generated content attached to tasks."""
from sqlalchemy import Column, String, Text, Boolean, ForeignKey, Enum
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type
from app.models.enum import AttachmentType


class Attachment(BaseModel):
    """Attachment model - AI-generated content like spreadsheets, documents, checklists."""

    __tablename__ = "attachments"

    # Basic info
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    attachment_type = Column(Enum(AttachmentType), nullable=False)

    # Content
    content = Column(json_type, nullable=False)  # The actual attachment content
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
    task = relationship("Task", back_populates="attachments")
    created_by = relationship("User")
    generated_by_message = relationship("Message")


class AttachmentVersion(BaseModel):
    """Version history for attachments."""

    __tablename__ = "attachment_versions"

    attachment_id = Column(uuid_fk_type, ForeignKey("attachments.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(String(20), nullable=False)
    content = Column(json_type, nullable=False)
    change_summary = Column(Text, nullable=True)

    created_by_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    attachment = relationship("Attachment")
    created_by = relationship("User")
