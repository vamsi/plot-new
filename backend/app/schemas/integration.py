"""Integration schemas — request/response models for integration endpoints."""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import Field

from app.schemas.base import BaseSchema, BaseResponseSchema


# =============================================================================
# PROVIDER
# =============================================================================

class IntegrationProviderResponse(BaseResponseSchema):
    slug: str
    name: str
    description: Optional[str] = None
    icon_url: Optional[str] = None
    category: str
    manifest: dict = Field(default_factory=dict)
    is_active: bool
    is_built_in: bool


class IntegrationProviderListResponse(BaseResponseSchema):
    slug: str
    name: str
    description: Optional[str] = None
    icon_url: Optional[str] = None
    category: str
    is_active: bool
    is_built_in: bool


# =============================================================================
# INSTANCE
# =============================================================================

class IntegrationInstanceCreate(BaseSchema):
    provider_slug: str
    plan_id: Optional[UUID] = None  # NULL = user-level default
    config: dict = Field(default_factory=dict)
    is_active: bool = True


class IntegrationInstanceUpdate(BaseSchema):
    config: Optional[dict] = None
    is_active: Optional[bool] = None


class IntegrationInstanceResponse(BaseResponseSchema):
    provider_id: UUID
    provider_slug: Optional[str] = None
    provider_name: Optional[str] = None
    user_id: UUID
    plan_id: Optional[UUID] = None
    config: dict = Field(default_factory=dict)
    is_active: bool
    last_triggered_at: Optional[datetime] = None
    error_count: int = 0
    last_error: Optional[str] = None
    has_credential: bool = False
    credential_auth_type: Optional[str] = None


# =============================================================================
# CREDENTIAL
# =============================================================================

class ApiKeyStore(BaseSchema):
    api_key: str


class OAuthInitResponse(BaseSchema):
    authorization_url: str


# =============================================================================
# DELIVERY LOG
# =============================================================================

class WebhookDeliveryResponse(BaseResponseSchema):
    event_id: UUID
    instance_id: UUID
    url: str
    method: str
    request_body: Optional[dict] = None
    response_status_code: Optional[int] = None
    response_body: Optional[str] = None
    status: str
    attempt_count: int = 0
    max_attempts: int = 5
    next_retry_at: Optional[datetime] = None
    duration_ms: Optional[int] = None


# =============================================================================
# TEST EVENT
# =============================================================================

class TestEventRequest(BaseSchema):
    event_type: str = "task.created"
    payload: dict = Field(default_factory=lambda: {
        "task": {"id": "test-id", "title": "Test Task", "status": "todo"},
        "plan": {"id": "test-id", "name": "Test Plan"},
    })
