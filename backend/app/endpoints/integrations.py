"""
Integration Endpoints
=====================
Provider catalog, instance CRUD, delivery logs, test events.
"""

import logging
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.models.integration_provider import IntegrationProvider
from app.models.integration_instance import IntegrationInstance
from app.models.domain_event import DomainEvent
from app.models.webhook_delivery import WebhookDelivery
from app.endpoints.dependencies import IntegrationInstanceDep
from app.schemas.integration import (
    IntegrationProviderResponse,
    IntegrationProviderListResponse,
    IntegrationInstanceCreate,
    IntegrationInstanceUpdate,
    IntegrationInstanceResponse,
    WebhookDeliveryResponse,
    TestEventRequest,
    McpServerCreate,
    McpServerUpdate,
    McpTestRequest,
    McpToolResponse,
    McpServerResponse,
    McpOAuthDiscoverRequest,
    McpOAuthDiscoverResponse,
    McpOAuthStartRequest,
    McpOAuthStartResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter()


# =============================================================================
# RESPONSE CONVERTERS
# =============================================================================

def _provider_list_response(p: IntegrationProvider) -> IntegrationProviderListResponse:
    return IntegrationProviderListResponse(
        id=p.id, slug=p.slug, name=p.name, description=p.description,
        icon_url=p.icon_url, category=p.category, is_active=p.is_active,
        is_built_in=p.is_built_in, created_at=p.created_at, updated_at=p.updated_at,
    )


def _provider_response(p: IntegrationProvider) -> IntegrationProviderResponse:
    return IntegrationProviderResponse(
        id=p.id, slug=p.slug, name=p.name, description=p.description,
        icon_url=p.icon_url, category=p.category, manifest=p.manifest or {},
        is_active=p.is_active, is_built_in=p.is_built_in,
        created_at=p.created_at, updated_at=p.updated_at,
    )


def _instance_response(
    inst: IntegrationInstance,
    provider: Optional[IntegrationProvider] = None,
) -> IntegrationInstanceResponse:
    prov = provider or inst.provider
    return IntegrationInstanceResponse(
        id=inst.id, provider_id=inst.provider_id,
        provider_slug=prov.slug if prov else None,
        provider_name=prov.name if prov else None,
        name=inst.name,
        user_id=inst.user_id, plot_id=inst.plot_id,
        config=inst.config or {}, is_active=inst.is_active,
        last_triggered_at=inst.last_triggered_at,
        error_count=inst.error_count or 0, last_error=inst.last_error,
        created_at=inst.created_at, updated_at=inst.updated_at,
    )


def _delivery_response(d: WebhookDelivery) -> WebhookDeliveryResponse:
    return WebhookDeliveryResponse(
        id=d.id, event_id=d.event_id, instance_id=d.instance_id,
        url=d.url, method=d.method, request_body=d.request_body,
        response_status_code=d.response_status_code,
        response_body=d.response_body, status=d.status,
        attempt_count=d.attempt_count or 0, max_attempts=d.max_attempts or 5,
        next_retry_at=d.next_retry_at, duration_ms=d.duration_ms,
        created_at=d.created_at, updated_at=d.updated_at,
    )


# =============================================================================
# PROVIDERS
# =============================================================================

@router.get("/integrations/providers", response_model=List[IntegrationProviderListResponse])
async def list_providers(
    auth: AuthContext = Depends(require_auth),
    category: Optional[str] = Query(None),
):
    """List all available integration providers."""
    query = select(IntegrationProvider).where(IntegrationProvider.is_active == True)
    if category:
        query = query.where(IntegrationProvider.category == category)
    query = query.order_by(IntegrationProvider.name)

    result = await auth.db.execute(query)
    providers = result.scalars().all()
    return [_provider_list_response(p) for p in providers]


@router.get("/integrations/providers/{slug}", response_model=IntegrationProviderResponse)
async def get_provider(
    slug: str,
    auth: AuthContext = Depends(require_auth),
):
    """Get a provider with full manifest."""
    result = await auth.db.execute(
        select(IntegrationProvider).where(IntegrationProvider.slug == slug)
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")
    return _provider_response(provider)


# =============================================================================
# INSTANCES
# =============================================================================

@router.get("/integrations/instances", response_model=List[IntegrationInstanceResponse])
async def list_instances(
    auth: AuthContext = Depends(require_auth),
    plot_id: Optional[UUID] = Query(None),
    scope: Optional[str] = Query(None),  # "user" or "plot"
):
    """List user's integration instances. Filter by plot_id or scope."""
    query = (
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.user_id == auth.user_id)
    )
    if plot_id:
        query = query.where(IntegrationInstance.plot_id == plot_id)
    if scope == "user":
        query = query.where(IntegrationInstance.plot_id.is_(None))
    elif scope == "plot":
        query = query.where(IntegrationInstance.plot_id.isnot(None))

    query = query.order_by(IntegrationInstance.created_at.desc())
    result = await auth.db.execute(query)
    instances = result.scalars().all()
    return [_instance_response(inst) for inst in instances]


@router.post("/integrations/instances", response_model=IntegrationInstanceResponse, status_code=201)
async def install_integration(
    data: IntegrationInstanceCreate,
    auth: AuthContext = Depends(require_auth),
):
    """Install an integration (create instance)."""
    # Look up provider by slug
    result = await auth.db.execute(
        select(IntegrationProvider).where(
            IntegrationProvider.slug == data.provider_slug,
            IntegrationProvider.is_active == True,
        )
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")

    instance = IntegrationInstance(
        provider_id=provider.id,
        user_id=auth.user_id,
        plot_id=data.plot_id,
        name=data.name,
        config=data.config,
        is_active=data.is_active,
    )
    auth.db.add(instance)
    await auth.db.commit()

    # Reload with relationships
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.id == instance.id)
    )
    instance = result.scalar_one()
    return _instance_response(instance, provider)


@router.get("/integrations/instances/{instance_id}", response_model=IntegrationInstanceResponse)
async def get_instance(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Get instance detail."""
    # Reload with relationships
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.id == instance.id)
    )
    inst = result.scalar_one()
    return _instance_response(inst)


@router.patch("/integrations/instances/{instance_id}", response_model=IntegrationInstanceResponse)
async def update_instance(
    data: IntegrationInstanceUpdate,
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Update instance config or active state."""
    if data.name is not None:
        instance.name = data.name
    if data.config is not None:
        instance.config = data.config
    if data.is_active is not None:
        instance.is_active = data.is_active

    await auth.db.commit()

    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.id == instance.id)
    )
    inst = result.scalar_one()
    return _instance_response(inst)


@router.delete("/integrations/instances/{instance_id}", status_code=204)
async def uninstall_integration(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Uninstall an integration (delete instance + deliveries)."""
    await auth.db.delete(instance)
    await auth.db.commit()


# =============================================================================
# DELIVERY LOG
# =============================================================================

@router.get(
    "/integrations/instances/{instance_id}/deliveries",
    response_model=List[WebhookDeliveryResponse],
)
async def list_deliveries(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """Get delivery log for an integration instance."""
    result = await auth.db.execute(
        select(WebhookDelivery)
        .where(WebhookDelivery.instance_id == instance.id)
        .order_by(WebhookDelivery.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    deliveries = result.scalars().all()
    return [_delivery_response(d) for d in deliveries]


# =============================================================================
# TEST EVENT
# =============================================================================

@router.post("/integrations/instances/{instance_id}/test")
async def send_test_event(
    data: TestEventRequest,
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Send a test event through this integration."""
    # Create a test domain event
    event = DomainEvent(
        event_type=data.event_type,
        plot_id=instance.plot_id or UUID("00000000-0000-0000-0000-000000000000"),
        user_id=auth.user_id,
        payload=data.payload,
    )
    auth.db.add(event)
    await auth.db.flush()

    # Load provider
    result = await auth.db.execute(
        select(IntegrationProvider).where(IntegrationProvider.id == instance.provider_id)
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")

    from app.services.integration_dispatcher import _execute_instance_action
    await _execute_instance_action(auth.db, event, instance, provider)

    # Fetch the delivery that was created
    result = await auth.db.execute(
        select(WebhookDelivery)
        .where(WebhookDelivery.event_id == event.id)
        .order_by(WebhookDelivery.created_at.desc())
    )
    delivery = result.scalar_one_or_none()
    if delivery:
        return _delivery_response(delivery)

    return {"status": "no matching action found for event type"}


# =============================================================================
# MCP SERVERS
# =============================================================================

def _mcp_server_response(
    inst: IntegrationInstance,
    tools: list | None = None,
) -> McpServerResponse:
    """Convert an MCP IntegrationInstance to a response."""
    config = inst.config or {}
    prov = inst.provider
    tool_responses = []
    if tools:
        tool_responses = [
            McpToolResponse(
                name=t.name,
                server_name=t.server_name,
                description=t.description,
                input_schema=t.input_schema,
            )
            for t in tools
        ]
    # Determine auth type
    auth_type = None
    oauth_connected = False
    if config.get("oauth_access_token"):
        auth_type = "oauth"
        oauth_connected = True
    elif config.get("auth_token"):
        auth_type = "token"

    return McpServerResponse(
        id=inst.id,
        name=inst.name,
        server_url=config.get("server_url", ""),
        provider_slug=prov.slug if prov else None,
        is_active=inst.is_active,
        tools=tool_responses,
        error_count=inst.error_count or 0,
        last_error=inst.last_error,
        auth_type=auth_type,
        oauth_connected=oauth_connected,
        transport=config.get("transport", "streamable_http"),
        created_at=inst.created_at,
        updated_at=inst.updated_at,
    )


@router.get("/integrations/mcp/servers", response_model=List[McpServerResponse])
async def list_mcp_servers(
    auth: AuthContext = Depends(require_auth),
):
    """List user's MCP servers with discovered tools."""
    from app.ai.mcp import mcp_manager

    result = await auth.db.execute(
        select(IntegrationInstance)
        .join(IntegrationProvider, IntegrationInstance.provider_id == IntegrationProvider.id)
        .options(selectinload(IntegrationInstance.provider))
        .where(
            IntegrationInstance.user_id == auth.user_id,
            IntegrationProvider.category == "mcp",
        )
        .order_by(IntegrationInstance.created_at.desc())
    )
    instances = result.scalars().all()

    responses = []
    for inst in instances:
        # Try to get cached tools from manager
        user_cache = mcp_manager._cache.get(auth.user_id, {})
        client = user_cache.get(inst.id)
        tools = client.tools if client else []
        responses.append(_mcp_server_response(inst, tools))

    return responses


@router.post("/integrations/mcp/servers", response_model=McpServerResponse, status_code=201)
async def add_mcp_server(
    data: McpServerCreate,
    auth: AuthContext = Depends(require_auth),
):
    """Add a new MCP server connection."""
    # Look up provider
    result = await auth.db.execute(
        select(IntegrationProvider).where(
            IntegrationProvider.slug == data.provider_slug,
            IntegrationProvider.is_active == True,
        )
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="MCP provider not found")

    # Check server limit
    result = await auth.db.execute(
        select(IntegrationInstance)
        .join(IntegrationProvider, IntegrationInstance.provider_id == IntegrationProvider.id)
        .where(
            IntegrationInstance.user_id == auth.user_id,
            IntegrationProvider.category == "mcp",
        )
    )
    existing_count = len(result.scalars().all())
    if existing_count >= 10:
        raise HTTPException(status_code=400, detail="Maximum 10 MCP servers per user")

    # Build config (auth_token stored in config, never returned in responses)
    config = {
        "server_url": data.server_url,
        "auth_header_name": data.auth_header_name,
        "auth_header_prefix": data.auth_header_prefix,
    }
    if data.auth_token:
        config["auth_token"] = data.auth_token

    instance = IntegrationInstance(
        provider_id=provider.id,
        user_id=auth.user_id,
        name=data.name,
        config=config,
        is_active=True,
    )
    auth.db.add(instance)
    await auth.db.commit()

    # Reload with relationships
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.id == instance.id)
    )
    instance = result.scalar_one()
    return _mcp_server_response(instance)


@router.patch("/integrations/mcp/servers/{instance_id}", response_model=McpServerResponse)
async def update_mcp_server(
    instance: IntegrationInstanceDep,
    data: McpServerUpdate,
    auth: AuthContext = Depends(require_auth),
):
    """Update an MCP server configuration."""
    from app.ai.mcp import mcp_manager

    config = instance.config or {}

    if data.name is not None:
        instance.name = data.name
    if data.server_url is not None:
        config["server_url"] = data.server_url
    if data.auth_token is not None:
        config["auth_token"] = data.auth_token
    if data.is_active is not None:
        instance.is_active = data.is_active

    instance.config = config
    # Reset error state on config change
    if data.server_url is not None or data.auth_token is not None:
        instance.error_count = 0
        instance.last_error = None

    await auth.db.commit()

    # Invalidate cached connections
    await mcp_manager.invalidate_user(auth.user_id)

    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.provider))
        .where(IntegrationInstance.id == instance.id)
    )
    inst = result.scalar_one()
    return _mcp_server_response(inst)


@router.delete("/integrations/mcp/servers/{instance_id}", status_code=204)
async def remove_mcp_server(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Remove an MCP server connection."""
    from app.ai.mcp import mcp_manager

    await auth.db.delete(instance)
    await auth.db.commit()
    await mcp_manager.invalidate_user(auth.user_id)


@router.post("/integrations/mcp/servers/test", response_model=List[McpToolResponse])
async def test_mcp_connection(
    data: McpTestRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Test an MCP server connection and return discovered tools."""
    from app.ai.mcp import mcp_manager

    auth_headers = {}
    if data.auth_token:
        auth_headers[data.auth_header_name] = f"{data.auth_header_prefix} {data.auth_token}"

    try:
        tools = await mcp_manager.test_connection(data.server_url, auth_headers)
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to connect: {type(e).__name__}: {str(e)[:200]}",
        )

    return [
        McpToolResponse(
            name=t.original_name,
            server_name=t.server_name,
            description=t.description,
            input_schema=t.input_schema,
        )
        for t in tools
    ]


# =============================================================================
# MCP OAUTH
# =============================================================================

@router.post("/integrations/mcp/oauth/discover", response_model=McpOAuthDiscoverResponse)
async def discover_mcp_oauth(
    data: McpOAuthDiscoverRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Discover if an MCP server supports OAuth and return auth metadata."""
    from app.ai.mcp.oauth import discover_auth_server

    metadata = await discover_auth_server(data.server_url)
    if not metadata:
        raise HTTPException(status_code=404, detail="Server does not support OAuth discovery")

    return McpOAuthDiscoverResponse(
        authorization_endpoint=metadata.authorization_endpoint,
        scopes_supported=metadata.scopes_supported,
        requires_registration=metadata.registration_endpoint is not None,
    )


@router.post("/integrations/mcp/oauth/start", response_model=McpOAuthStartResponse)
async def start_mcp_oauth(
    data: McpOAuthStartRequest,
    request: Request,
    auth: AuthContext = Depends(require_auth),
):
    """
    Start an OAuth 2.1 + PKCE flow for an MCP server.
    Returns the authorization URL to open in a popup.
    """
    import secrets as secrets_mod
    from app.ai.mcp.oauth import (
        discover_auth_server,
        register_client,
        generate_pkce_pair,
        store_pending_state,
        OAuthPendingState,
    )

    # Discover auth server
    metadata = await discover_auth_server(data.server_url)
    if not metadata:
        raise HTTPException(status_code=400, detail="Server does not support OAuth")

    # Generate PKCE pair
    code_verifier, code_challenge = generate_pkce_pair()

    # Build callback URL from the actual request origin (works in both dev + prod).
    # In dev: request comes through Vite proxy → base_url is http://localhost:8000/
    # The popup redirect must go to a URL the *browser* can reach, so use FRONTEND_URL
    # (localhost:5173) which Vite proxies to the backend.
    from app.core.config import settings
    callback_url = f"{settings.FRONTEND_URL.rstrip('/')}/api/integrations/mcp/oauth/callback"

    client_id = ""
    client_secret = None

    if metadata.registration_endpoint:
        try:
            client_info = await register_client(metadata, callback_url)
            client_id = client_info.client_id
            client_secret = client_info.client_secret
        except Exception as e:
            logger.warning(f"Dynamic client registration failed: {e}")
            raise HTTPException(
                status_code=400,
                detail=f"OAuth client registration failed: {str(e)[:200]}",
            )
    else:
        # Server doesn't advertise a registration endpoint.
        # Per MCP spec, servers SHOULD support dynamic registration.
        # Fall back: attempt registration anyway at a common path, or fail gracefully.
        logger.warning(f"No registration endpoint for {data.server_url}. OAuth may not be supported.")
        raise HTTPException(
            status_code=400,
            detail="This server does not support OAuth dynamic client registration. Use a manual auth token instead.",
        )

    # Generate state parameter
    state = secrets_mod.token_urlsafe(32)

    # Store pending state
    store_pending_state(state, OAuthPendingState(
        code_verifier=code_verifier,
        server_url=data.server_url,
        user_id=auth.user_id,
        instance_id=data.instance_id,
        auth_metadata=metadata,
        client_id=client_id,
        client_secret=client_secret,
    ))

    # Build authorization URL
    from urllib.parse import urlencode
    scope = " ".join(metadata.scopes_supported) if metadata.scopes_supported else ""
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": callback_url,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
        "state": state,
    }
    if scope:
        params["scope"] = scope

    auth_url = f"{metadata.authorization_endpoint}?{urlencode(params)}"

    return McpOAuthStartResponse(auth_url=auth_url, state=state)


@router.get("/integrations/mcp/oauth/callback")
async def mcp_oauth_callback(
    code: str = Query(...),
    state: str = Query(...),
):
    """
    OAuth callback handler. Exchanges code for tokens, stores them encrypted,
    and returns an HTML page that notifies the opener window via postMessage.
    """
    from fastapi.responses import HTMLResponse
    from app.ai.mcp.oauth import pop_pending_state, exchange_code
    from app.core.crypto import encrypt_token
    from app.core.config import settings
    from app.core.database import async_session_maker

    # Look up pending state
    pending = pop_pending_state(state)
    if not pending:
        return HTMLResponse(
            content=_oauth_result_html(success=False, error="Invalid or expired OAuth state"),
            status_code=400,
        )

    # Exchange code for tokens
    callback_url = f"{settings.FRONTEND_URL.rstrip('/')}/api/integrations/mcp/oauth/callback"
    try:
        token_resp = await exchange_code(
            metadata=pending.auth_metadata,
            code=code,
            code_verifier=pending.code_verifier,
            redirect_uri=callback_url,
            client_id=pending.client_id,
            client_secret=pending.client_secret,
        )
    except Exception as e:
        logger.warning(f"OAuth code exchange failed: {e}")
        return HTMLResponse(
            content=_oauth_result_html(success=False, error=f"Token exchange failed: {str(e)[:200]}"),
            status_code=400,
        )

    # Encrypt tokens
    encrypted_access = encrypt_token(token_resp.access_token)
    encrypted_refresh = encrypt_token(token_resp.refresh_token) if token_resp.refresh_token else None

    import time as time_mod

    # Store in database
    async with async_session_maker() as db:
        if pending.instance_id:
            # Update existing instance
            result = await db.execute(
                select(IntegrationInstance).where(
                    IntegrationInstance.id == pending.instance_id,
                    IntegrationInstance.user_id == pending.user_id,
                )
            )
            instance = result.scalar_one_or_none()
            if instance:
                config = dict(instance.config or {})
                config["oauth_access_token"] = encrypted_access
                if encrypted_refresh:
                    config["oauth_refresh_token"] = encrypted_refresh
                if token_resp.expires_in:
                    config["oauth_token_expires_at"] = time_mod.time() + token_resp.expires_in
                config["oauth_server_url"] = pending.server_url
                config["oauth_token_endpoint"] = pending.auth_metadata.token_endpoint
                config["oauth_client_id"] = pending.client_id
                if pending.client_secret:
                    config["oauth_client_secret"] = pending.client_secret
                # Remove manual auth_token if OAuth now connected
                config.pop("auth_token", None)
                instance.config = config
                instance.error_count = 0
                instance.last_error = None
                await db.commit()
                instance_id = str(instance.id)
            else:
                return HTMLResponse(
                    content=_oauth_result_html(success=False, error="Instance not found"),
                    status_code=404,
                )
        else:
            # Create new instance
            result = await db.execute(
                select(IntegrationProvider).where(
                    IntegrationProvider.slug == "mcp-custom",
                    IntegrationProvider.is_active == True,
                )
            )
            provider = result.scalar_one_or_none()
            if not provider:
                return HTMLResponse(
                    content=_oauth_result_html(success=False, error="MCP provider not found"),
                    status_code=500,
                )

            from urllib.parse import urlparse
            parsed = urlparse(pending.server_url)
            server_name = parsed.netloc or "MCP Server"

            config = {
                "server_url": pending.server_url,
                "oauth_access_token": encrypted_access,
                "oauth_token_endpoint": pending.auth_metadata.token_endpoint,
                "oauth_client_id": pending.client_id,
            }
            if encrypted_refresh:
                config["oauth_refresh_token"] = encrypted_refresh
            if token_resp.expires_in:
                config["oauth_token_expires_at"] = time_mod.time() + token_resp.expires_in
            config["oauth_server_url"] = pending.server_url
            if pending.client_secret:
                config["oauth_client_secret"] = pending.client_secret

            instance = IntegrationInstance(
                provider_id=provider.id,
                user_id=pending.user_id,
                name=server_name,
                config=config,
                is_active=True,
            )
            db.add(instance)
            await db.commit()
            instance_id = str(instance.id)

    # Invalidate MCP manager cache
    from app.ai.mcp import mcp_manager
    await mcp_manager.invalidate_user(pending.user_id)

    return HTMLResponse(content=_oauth_result_html(success=True, instance_id=instance_id))


def _oauth_result_html(
    success: bool, instance_id: str | None = None, error: str | None = None
) -> str:
    """Generate HTML that posts result to opener window and closes popup."""
    if success:
        message = f'{{"type": "mcp-oauth-success", "instance_id": "{instance_id}"}}'
        title = "Connected!"
        body_text = "Authorization successful. This window will close automatically."
    else:
        import json
        safe_error = json.dumps(error or "Unknown error")
        message = f'{{"type": "mcp-oauth-error", "error": {safe_error}}}'
        title = "Authorization Failed"
        body_text = f"Error: {error or 'Unknown error'}"

    return f"""<!DOCTYPE html>
<html>
<head><title>{title}</title></head>
<body>
<p>{body_text}</p>
<script>
  if (window.opener) {{
    window.opener.postMessage({message}, '*');
  }}
  setTimeout(function() {{ window.close(); }}, 2000);
</script>
</body>
</html>"""
