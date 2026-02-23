"""
Integration Endpoints
=====================
Provider catalog, instance CRUD, delivery logs, test events.
"""

import logging
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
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
