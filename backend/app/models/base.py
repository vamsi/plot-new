"""Base model with common fields for all models."""
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, String
from sqlalchemy.ext.declarative import declared_attr
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.dialects.postgresql import UUID, JSONB, ARRAY

# Shared PostgreSQL column types — imported by all model files
uuid_fk_type = UUID(as_uuid=True)
json_type = JSONB
array_type = ARRAY(String)


def utcnow() -> datetime:
    """Return current UTC time as a timezone-aware datetime.

    All DB columns use 'timestamp with time zone' (timestamptz).
    Import this from app.models.base wherever you need the current time.
    """
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    """Base class for all models."""

    @declared_attr
    def __tablename__(cls) -> str:
        return cls.__name__.lower()


class TimeStampMixin:
    """Mixin that adds created_at and updated_at timestamps."""

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class UUIDMixin:
    """Mixin that adds a UUID primary key."""

    @declared_attr
    def id(cls):
        return Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class BaseModel(Base, UUIDMixin, TimeStampMixin):
    """Abstract base model with UUID and timestamps."""

    __abstract__ = True

    def to_dict(self):
        """Convert model to dictionary."""
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}
