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
    plot_id: Optional[UUID] = None  # NULL = user-level default
    name: Optional[str] = None
    config: dict = Field(default_factory=dict)
    is_active: bool = True


class IntegrationInstanceUpdate(BaseSchema):
    name: Optional[str] = None
    config: Optional[dict] = None
    is_active: Optional[bool] = None


class IntegrationInstanceResponse(BaseResponseSchema):
    provider_id: UUID
    provider_slug: Optional[str] = None
    provider_name: Optional[str] = None
    name: Optional[str] = None
    user_id: UUID
    plot_id: Optional[UUID] = None
    config: dict = Field(default_factory=dict)
    is_active: bool
    last_triggered_at: Optional[datetime] = None
    error_count: int = 0
    last_error: Optional[str] = None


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
        "plot": {"id": "test-id", "name": "Test Plot"},
    })


# =============================================================================
# MCP SERVERS
# =============================================================================

class McpServerCreate(BaseSchema):
    name: str
    server_url: str
    auth_token: Optional[str] = None
    auth_header_name: str = "Authorization"
    auth_header_prefix: str = "Bearer"
    provider_slug: str = "mcp-custom"


class McpServerUpdate(BaseSchema):
    name: Optional[str] = None
    server_url: Optional[str] = None
    auth_token: Optional[str] = None
    is_active: Optional[bool] = None


class McpTestRequest(BaseSchema):
    server_url: str
    auth_token: Optional[str] = None
    auth_header_name: str = "Authorization"
    auth_header_prefix: str = "Bearer"


class McpToolResponse(BaseSchema):
    name: str
    server_name: str
    description: str
    input_schema: dict = Field(default_factory=dict)


class McpServerResponse(BaseResponseSchema):
    name: Optional[str] = None
    server_url: str
    provider_slug: Optional[str] = None
    is_active: bool
    tools: list[McpToolResponse] = Field(default_factory=list)
    error_count: int = 0
    last_error: Optional[str] = None
    auth_type: Optional[str] = None  # "oauth", "token", or None
    oauth_connected: bool = False
    transport: str = "streamable_http"


# =============================================================================
# MCP OAUTH
# =============================================================================

class McpOAuthDiscoverRequest(BaseSchema):
    server_url: str


class McpOAuthDiscoverResponse(BaseSchema):
    authorization_endpoint: str
    scopes_supported: list[str] = Field(default_factory=list)
    requires_registration: bool = False


class McpOAuthStartRequest(BaseSchema):
    server_url: str
    instance_id: Optional[UUID] = None


class McpOAuthStartResponse(BaseSchema):
    auth_url: str
    state: str
