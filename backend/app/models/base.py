"""Base model with common fields for all models."""
import uuid
from datetime import datetime
from sqlalchemy import Column, DateTime, String
from sqlalchemy.ext.declarative import declared_attr
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

# Use String for SQLite, UUID for PostgreSQL
if settings.DATABASE_URL.startswith("sqlite"):
    from sqlalchemy import String as UUIDType
    uuid_column_type = String(36)
else:
    from sqlalchemy.dialects.postgresql import UUID as UUIDType
    uuid_column_type = UUIDType(as_uuid=True)


class Base(DeclarativeBase):
    """Base class for all models."""

    @declared_attr
    def __tablename__(cls) -> str:
        return cls.__name__.lower()


class TimeStampMixin:
    """Mixin that adds created_at and updated_at timestamps."""

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class UUIDMixin:
    """Mixin that adds a UUID primary key."""

    @declared_attr
    def id(cls):
        if settings.DATABASE_URL.startswith("sqlite"):
            return Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
        else:
            from sqlalchemy.dialects.postgresql import UUID
            return Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class BaseModel(Base, UUIDMixin, TimeStampMixin):
    """Abstract base model with UUID and timestamps."""

    __abstract__ = True

    def to_dict(self):
        """Convert model to dictionary."""
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}
