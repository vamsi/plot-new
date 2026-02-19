"""User model."""
from sqlalchemy import Column, String, Boolean
from sqlalchemy.orm import relationship

from app.models.base import BaseModel


class User(BaseModel):
    """User model."""

    __tablename__ = "users"

    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=True, index=True)  # Nullable for passwordless
    full_name = Column(String(255), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    hashed_password = Column(String(255), nullable=True)  # Nullable for passwordless auth
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    is_onboarded = Column(Boolean, default=False)

    # Onboarding profile data
    role = Column(String(100), nullable=True)  # e.g., "founder", "developer", "designer"
    company = Column(String(255), nullable=True)
    company_size = Column(String(50), nullable=True)  # e.g., "solo", "2-10", "11-50"
    use_case = Column(String(100), nullable=True)  # e.g., "personal", "startup", "enterprise"
    referral_source = Column(String(100), nullable=True)  # How they heard about us
