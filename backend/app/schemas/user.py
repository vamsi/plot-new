"""User schemas."""
from typing import Optional
from pydantic import Field, EmailStr
from app.schemas.base import BaseSchema, BaseResponseSchema


class UserCreate(BaseSchema):
    """Schema for creating a user (legacy - kept for compatibility)."""

    email: EmailStr
    username: str = Field(..., min_length=3, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")
    full_name: Optional[str] = Field(None, max_length=255)
    password: str = Field(..., min_length=8)


class UserUpdate(BaseSchema):
    """Schema for updating a user."""

    full_name: Optional[str] = Field(None, max_length=255)
    avatar_url: Optional[str] = None
    username: Optional[str] = Field(None, min_length=3, max_length=100, pattern=r"^[a-zA-Z0-9_-]+$")


class UserResponse(BaseResponseSchema):
    """User response schema."""

    email: str
    username: Optional[str]
    full_name: Optional[str]
    avatar_url: Optional[str]
    is_active: bool
    is_verified: bool
    is_onboarded: bool = False
    role: Optional[str] = None
    company: Optional[str] = None
    company_size: Optional[str] = None
    use_case: Optional[str] = None


class UserProfileResponse(UserResponse):
    """Extended user response including credit balance for /me endpoint."""

    credit_balance: int = 0
    plan_tier: str = "free"


class UserLogin(BaseSchema):
    """Schema for user login (legacy password-based)."""

    email: EmailStr
    password: str


class TokenResponse(BaseSchema):
    """Schema for token response."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class TokenRefresh(BaseSchema):
    """Schema for token refresh."""

    refresh_token: str


# =============================================================================
# PASSWORDLESS AUTH SCHEMAS
# =============================================================================

class SendCodeRequest(BaseSchema):
    """Request to send verification code to email."""

    email: EmailStr


class SendCodeResponse(BaseSchema):
    """Response after sending verification code."""

    message: str
    email: str
    expires_in: int = 600  # 10 minutes


class VerifyCodeRequest(BaseSchema):
    """Request to verify code and authenticate."""

    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)


class ResolvedInvite(BaseSchema):
    """A pending invite that was resolved on login."""

    plot_name: str


class VerifyCodeResponse(BaseSchema):
    """Response after successful code verification.

    Tokens are delivered via httpOnly cookies — NOT in the response body.
    """

    is_new_user: bool
    resolved_invites: list[ResolvedInvite] = []


# =============================================================================
# ONBOARDING SCHEMAS
# =============================================================================

class ResolvedInvitePlotOnly(BaseSchema):
    """A pending invite that was resolved on login ."""

    plot_name: str


class OnboardingRequest(BaseSchema):
    """Request to complete onboarding."""

    # Step 1: About you
    full_name: str = Field(..., min_length=1, max_length=255)
    role: str = Field(..., min_length=1, max_length=100)
    referral_source: Optional[str] = Field(None, max_length=100)

    # Step 2: Your work (optional)
    company: Optional[str] = Field(None, max_length=255)
    company_size: Optional[str] = Field(None, max_length=50)
    use_case: Optional[str] = Field(None, max_length=100)


class OnboardingResponse(BaseSchema):
    """Response after completing onboarding."""

    user: "UserResponse"
