"""
Integration Endpoints
=====================
Provider catalog, instance CRUD, OAuth flow, delivery logs, webhook reception.
"""

import hmac
import hashlib
import logging
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.auth_context import AuthContext, require_auth
from app.core.config import settings
from app.models.integration_provider import IntegrationProvider
from app.models.integration_instance import IntegrationInstance
from app.models.integration_credential import IntegrationCredential
from app.models.domain_event import DomainEvent
from app.models.webhook_delivery import WebhookDelivery
from app.endpoints.dependencies import IntegrationInstanceDep
from app.services.integration_crypto import encrypt_credential, decrypt_credential
from app.services.events import emit_event
from app.schemas.integration import (
    IntegrationProviderResponse,
    IntegrationProviderListResponse,
    IntegrationInstanceCreate,
    IntegrationInstanceUpdate,
    IntegrationInstanceResponse,
    ApiKeyStore,
    OAuthInitResponse,
    WebhookDeliveryResponse,
    TestEventRequest,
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
    has_cred = inst.credential is not None and inst.credential.encrypted_data is not None
    cred_type = inst.credential.auth_type if inst.credential else None
    prov = provider or inst.provider
    return IntegrationInstanceResponse(
        id=inst.id, provider_id=inst.provider_id,
        provider_slug=prov.slug if prov else None,
        provider_name=prov.name if prov else None,
        user_id=inst.user_id, plot_id=inst.plot_id,
        config=inst.config or {}, is_active=inst.is_active,
        last_triggered_at=inst.last_triggered_at,
        error_count=inst.error_count or 0, last_error=inst.last_error,
        has_credential=has_cred, credential_auth_type=cred_type,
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
        .options(
            selectinload(IntegrationInstance.provider),
            selectinload(IntegrationInstance.credential),
        )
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

    # Check for existing instance
    existing_query = select(IntegrationInstance).where(
        IntegrationInstance.user_id == auth.user_id,
        IntegrationInstance.provider_id == provider.id,
    )
    if data.plot_id:
        existing_query = existing_query.where(IntegrationInstance.plot_id == data.plot_id)
    else:
        existing_query = existing_query.where(IntegrationInstance.plot_id.is_(None))

    result = await auth.db.execute(existing_query)
    if result.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Integration already installed")

    instance = IntegrationInstance(
        provider_id=provider.id,
        user_id=auth.user_id,
        plot_id=data.plot_id,
        config=data.config,
        is_active=data.is_active,
    )
    auth.db.add(instance)

    # Create credential placeholder based on manifest auth config
    manifest = provider.manifest or {}
    auth_config = manifest.get("auth", {})
    auth_type = auth_config.get("type", "none")
    credential = IntegrationCredential(
        instance_id=instance.id,
        auth_type=auth_type,
    )
    # We need to flush first to get instance.id
    await auth.db.flush()
    credential.instance_id = instance.id
    auth.db.add(credential)

    await auth.db.commit()

    # Reload with relationships
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(
            selectinload(IntegrationInstance.provider),
            selectinload(IntegrationInstance.credential),
        )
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
        .options(
            selectinload(IntegrationInstance.provider),
            selectinload(IntegrationInstance.credential),
        )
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
    if data.config is not None:
        instance.config = data.config
    if data.is_active is not None:
        instance.is_active = data.is_active

    await auth.db.commit()

    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(
            selectinload(IntegrationInstance.provider),
            selectinload(IntegrationInstance.credential),
        )
        .where(IntegrationInstance.id == instance.id)
    )
    inst = result.scalar_one()
    return _instance_response(inst)


@router.delete("/integrations/instances/{instance_id}", status_code=204)
async def uninstall_integration(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Uninstall an integration (delete instance + credential + deliveries)."""
    await auth.db.delete(instance)
    await auth.db.commit()


# =============================================================================
# OAUTH
# =============================================================================

@router.post("/integrations/instances/{instance_id}/oauth", response_model=OAuthInitResponse)
async def initiate_oauth(
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Start OAuth flow — returns the authorization URL to redirect the user."""
    result = await auth.db.execute(
        select(IntegrationProvider).where(IntegrationProvider.id == instance.provider_id)
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")

    manifest = provider.manifest or {}
    auth_config = manifest.get("auth", {})
    if auth_config.get("type") != "oauth2":
        raise HTTPException(status_code=400, detail="Provider does not use OAuth2")

    authorization_url = auth_config.get("authorization_url", "")
    client_id = auth_config.get("client_id", "")
    scopes = auth_config.get("scopes", [])
    redirect_uri = f"{settings.FRONTEND_URL}/api/integrations/oauth/callback"

    # Build authorization URL with query parameters
    scope_str = " ".join(scopes)
    url = (
        f"{authorization_url}"
        f"?client_id={client_id}"
        f"&redirect_uri={redirect_uri}"
        f"&scope={scope_str}"
        f"&state={instance.id}"
        f"&response_type=code"
    )

    return OAuthInitResponse(authorization_url=url)


@router.get("/integrations/oauth/callback")
async def oauth_callback(
    code: str = Query(...),
    state: str = Query(...),  # instance_id
    auth: AuthContext = Depends(require_auth),
):
    """OAuth callback — exchanges code for token and stores encrypted credential."""
    import httpx

    instance_id = UUID(state)
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.credential))
        .where(
            IntegrationInstance.id == instance_id,
            IntegrationInstance.user_id == auth.user_id,
        )
    )
    instance = result.scalar_one_or_none()
    if not instance:
        raise HTTPException(status_code=404, detail="Instance not found")

    result = await auth.db.execute(
        select(IntegrationProvider).where(IntegrationProvider.id == instance.provider_id)
    )
    provider = result.scalar_one_or_none()
    if not provider:
        raise HTTPException(status_code=404, detail="Provider not found")

    manifest = provider.manifest or {}
    auth_config = manifest.get("auth", {})
    token_url = auth_config.get("token_url", "")
    client_id = auth_config.get("client_id", "")
    client_secret = auth_config.get("client_secret", "")

    # Exchange code for token
    async with httpx.AsyncClient() as client:
        resp = await client.post(token_url, data={
            "grant_type": "authorization_code",
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": f"{settings.FRONTEND_URL}/api/integrations/oauth/callback",
        })

    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail="OAuth token exchange failed")

    token_data = resp.json()

    # Store encrypted credential
    credential = instance.credential
    if not credential:
        credential = IntegrationCredential(
            instance_id=instance.id,
            auth_type="oauth2",
        )
        auth.db.add(credential)

    credential.encrypted_data = encrypt_credential(token_data)
    if "expires_in" in token_data:
        from datetime import datetime, timedelta
        credential.token_expires_at = datetime.utcnow() + timedelta(seconds=token_data["expires_in"])

    await auth.db.commit()

    # Return HTML that posts message back to opener window
    return {
        "html": '<script>window.opener.postMessage({type:"oauth_complete",success:true},"*");window.close();</script>'
    }


@router.put("/integrations/instances/{instance_id}/api-key")
async def store_api_key(
    data: ApiKeyStore,
    instance: IntegrationInstanceDep,
    auth: AuthContext = Depends(require_auth),
):
    """Store an API key for an integration instance."""
    result = await auth.db.execute(
        select(IntegrationCredential).where(
            IntegrationCredential.instance_id == instance.id,
        )
    )
    credential = result.scalar_one_or_none()
    if not credential:
        credential = IntegrationCredential(
            instance_id=instance.id,
            auth_type="api_key",
        )
        auth.db.add(credential)

    credential.auth_type = "api_key"
    credential.encrypted_data = encrypt_credential({"api_key": data.api_key})
    await auth.db.commit()

    return {"status": "ok"}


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

    # Reload instance with credential
    result = await auth.db.execute(
        select(IntegrationInstance)
        .options(selectinload(IntegrationInstance.credential))
        .where(IntegrationInstance.id == instance.id)
    )
    instance = result.scalar_one()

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
# INBOUND WEBHOOKS
# =============================================================================

@router.post("/integrations/webhooks/{instance_id}/inbound")
async def receive_inbound_webhook(
    instance_id: UUID,
    request: Request,
):
    """Receive external events (no auth, signature verified)."""
    from app.core.database import async_session_maker

    async with async_session_maker() as db:
        result = await db.execute(
            select(IntegrationInstance)
            .options(selectinload(IntegrationInstance.credential))
            .where(IntegrationInstance.id == instance_id)
        )
        instance = result.scalar_one_or_none()
        if not instance:
            raise HTTPException(status_code=404, detail="Instance not found")

        # Verify webhook signature if secret is configured
        webhook_secret = (instance.config or {}).get("webhook_secret")
        if webhook_secret:
            body = await request.body()
            sig_header = request.headers.get("X-Webhook-Signature", "")
            expected_sig = hmac.new(
                webhook_secret.encode(), body, hashlib.sha256
            ).hexdigest()
            if not hmac.compare_digest(sig_header, expected_sig):
                raise HTTPException(status_code=401, detail="Invalid webhook signature")

        body_json = await request.json()

        # Create a domain event from the inbound webhook
        event = DomainEvent(
            event_type=body_json.get("event_type", "webhook.received"),
            plot_id=instance.plot_id or UUID("00000000-0000-0000-0000-000000000000"),
            payload=body_json,
        )
        db.add(event)
        await db.commit()

        return {"status": "received"}
