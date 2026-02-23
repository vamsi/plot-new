"""Integration dispatcher — finds matching instances, resolves templates, executes HTTP calls."""
import hashlib
import hmac
import json
import logging
import re
import time
from datetime import datetime, timedelta
from typing import Optional
from uuid import UUID

import httpx
from sqlalchemy import select, or_

from app.core.database import async_session_maker
from app.models.domain_event import DomainEvent
from app.models.integration_instance import IntegrationInstance
from app.models.integration_provider import IntegrationProvider
from app.models.webhook_delivery import WebhookDelivery
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator

logger = logging.getLogger(__name__)

# Retry backoff schedule (seconds)
RETRY_DELAYS = [10, 60, 300, 1800, 7200]  # 10s, 1m, 5m, 30m, 2h


async def dispatch_event(event_id: UUID, plot_id: UUID, event_type: str):
    """Open a fresh DB session, find matching instances, and execute actions."""
    async with async_session_maker() as db:
        # Load the event
        event = await db.get(DomainEvent, event_id)
        if not event:
            return

        # Find matching integration instances (layered scope resolution)
        instances = await _find_matching_instances(db, plot_id, event_type)

        for instance, provider in instances:
            try:
                await _execute_instance_action(db, event, instance, provider)
            except Exception:
                logger.exception(
                    "Failed to execute integration %s for event %s",
                    instance.id, event_id,
                )

        # Mark event as dispatched
        event.is_dispatched = True
        event.dispatch_count = (event.dispatch_count or 0) + 1
        await db.commit()


async def _find_matching_instances(
    db, plot_id: UUID, event_type: str
) -> list[tuple[IntegrationInstance, IntegrationProvider]]:
    """Find active instances that match this event, applying layered scope resolution.

    1. Query all active instances where user is plot owner/collaborator/space member
       AND (plot_id matches OR plot_id IS NULL for user-level defaults)
    2. Deduplicate: plot-level overrides user-level for same provider
    """
    # Get plot to find owner
    plot = await db.get(Plot, plot_id)
    if not plot:
        return []

    # Collect user IDs who should have integrations triggered:
    # plot owner + all collaborators
    user_ids = set()
    if plot.created_by_id:
        user_ids.add(plot.created_by_id)

    collab_result = await db.execute(
        select(PlotCollaborator.user_id).where(PlotCollaborator.plot_id == plot_id)
    )
    for (uid,) in collab_result:
        user_ids.add(uid)

    if not user_ids:
        return []

    # Query instances: (plot-specific OR user-level defaults) for these users
    result = await db.execute(
        select(IntegrationInstance, IntegrationProvider)
        .join(IntegrationProvider, IntegrationInstance.provider_id == IntegrationProvider.id)
        .where(
            IntegrationInstance.user_id.in_(user_ids),
            IntegrationInstance.is_active == True,
            IntegrationProvider.is_active == True,
            or_(
                IntegrationInstance.plot_id == plot_id,
                IntegrationInstance.plot_id.is_(None),
            ),
        )
    )
    rows = result.all()

    # Deduplicate: plot-level wins over user-level for same (user_id, provider_id)
    best: dict[tuple, tuple[IntegrationInstance, IntegrationProvider]] = {}
    for instance, provider in rows:
        key = (instance.user_id, instance.provider_id)
        existing = best.get(key)
        if existing is None:
            best[key] = (instance, provider)
        else:
            # plot-level (not None) takes priority
            if instance.plot_id is not None and existing[0].plot_id is None:
                best[key] = (instance, provider)

    # Filter by trigger matching + user's event selection
    matched = []
    for (instance, provider) in best.values():
        # If user configured specific events, respect that filter
        user_events = (instance.config or {}).get("events")
        if isinstance(user_events, list) and len(user_events) > 0:
            if event_type not in user_events:
                continue

        # Skip if no webhook URL configured
        webhook_url = (instance.config or {}).get("webhook_url")
        if not webhook_url:
            continue

        manifest = provider.manifest or {}
        actions = manifest.get("actions", [])
        for action in actions:
            triggers = action.get("triggers", [])
            if event_type in triggers:
                matched.append((instance, provider))
                break  # Only add once per instance

    return matched


async def _execute_instance_action(
    db,
    event: DomainEvent,
    instance: IntegrationInstance,
    provider: IntegrationProvider,
):
    """Resolve manifest templates and execute the HTTP call for matching actions."""
    manifest = provider.manifest or {}
    actions = manifest.get("actions", [])

    # Build template context
    context = _build_template_context(event, instance, provider)

    for action in actions:
        triggers = action.get("triggers", [])
        if event.event_type not in triggers:
            continue

        # Check trigger filter
        trigger_filter = None
        trigger_defs = manifest.get("triggers", [])
        for td in trigger_defs:
            if td.get("event") == event.event_type:
                trigger_filter = td.get("filter")
                break

        if trigger_filter and not _matches_filter(event.payload, trigger_filter):
            continue

        url = _resolve_template(action.get("url", ""), context)
        method = action.get("method", "POST").upper()
        headers = {
            k: _resolve_template(v, context)
            for k, v in action.get("headers", {}).items()
        }
        body_template = action.get("body_template")
        body = _resolve_body_template(body_template, context) if body_template else None

        await _send_webhook(db, event, instance, url, method, headers, body)

        # Update instance metadata
        instance.last_triggered_at = datetime.utcnow()
        await db.commit()


async def _send_webhook(
    db,
    event: DomainEvent,
    instance: IntegrationInstance,
    url: str,
    method: str,
    headers: dict,
    body: Optional[dict],
):
    """Execute HTTP call and log the delivery."""
    delivery = WebhookDelivery(
        event_id=event.id,
        instance_id=instance.id,
        url=url,
        method=method,
        request_body=body,
        status="pending",
    )
    db.add(delivery)
    await db.flush()

    start = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.request(
                method=method,
                url=url,
                headers=headers,
                json=body,
            )
        duration = int((time.monotonic() - start) * 1000)

        delivery.response_status_code = resp.status_code
        delivery.response_body = resp.text[:4096] if resp.text else None
        delivery.duration_ms = duration
        delivery.attempt_count = 1

        if 200 <= resp.status_code < 300:
            delivery.status = "success"
        else:
            delivery.status = "retrying"
            delivery.next_retry_at = datetime.utcnow() + timedelta(seconds=RETRY_DELAYS[0])
            instance.error_count = (instance.error_count or 0) + 1
            instance.last_error = f"HTTP {resp.status_code}"

    except Exception as exc:
        duration = int((time.monotonic() - start) * 1000)
        delivery.duration_ms = duration
        delivery.status = "retrying"
        delivery.attempt_count = 1
        delivery.next_retry_at = datetime.utcnow() + timedelta(seconds=RETRY_DELAYS[0])
        delivery.response_body = str(exc)[:4096]
        instance.error_count = (instance.error_count or 0) + 1
        instance.last_error = str(exc)[:500]

    await db.commit()


def _build_template_context(
    event: DomainEvent,
    instance: IntegrationInstance,
    provider: IntegrationProvider,
) -> dict:
    """Build the variable context for template resolution."""
    context = {
        "event": {
            "event_type": event.event_type,
            "timestamp": event.created_at.isoformat() if event.created_at else "",
            "summary": _event_summary(event),
        },
        "config": instance.config or {},
        "credential": {},
    }

    # Flatten payload into context
    payload = event.payload or {}
    for key in ("task", "plot"):
        if key in payload:
            context[key] = payload[key]

    # Compute HMAC signature if webhook secret is in config
    webhook_secret = (instance.config or {}).get("webhook_secret")
    if webhook_secret:
        payload_str = json.dumps(event.payload or {}, sort_keys=True)
        sig = hmac.new(
            webhook_secret.encode(), payload_str.encode(), hashlib.sha256
        ).hexdigest()
        context.setdefault("computed", {})["hmac_signature"] = sig

    return context


def _event_summary(event: DomainEvent) -> str:
    """Generate a human-readable summary from event data."""
    payload = event.payload or {}
    task_title = payload.get("task", {}).get("title", "")
    plot_name = payload.get("plot", {}).get("name", "")

    summaries = {
        "task.created": f"New task created: {task_title}",
        "task.updated": f"Task updated: {task_title}",
        "task.status_changed": f"Task status changed: {task_title} → {payload.get('new_status', '')}",
        "task.assigned": f"Task assigned: {task_title}",
        "task.deleted": f"Task deleted: {task_title}",
        "plot.updated": f"Plot updated: {plot_name}",
        "plot.completed": f"Plot completed: {plot_name}",
    }
    return summaries.get(event.event_type, f"{event.event_type}: {task_title or plot_name}")


_TEMPLATE_RE = re.compile(r"\{\{([\w.]+)\}\}")


def _resolve_template(template: str, context: dict) -> str:
    """Replace {{dotted.path}} placeholders with values from context."""
    def _replace(match):
        path = match.group(1)
        parts = path.split(".")
        val = context
        for part in parts:
            if isinstance(val, dict):
                val = val.get(part, "")
            else:
                return ""
        return str(val) if val is not None else ""

    return _TEMPLATE_RE.sub(_replace, template)


def _resolve_body_template(template: dict, context: dict) -> dict:
    """Recursively resolve templates in a body dict."""
    result = {}
    for key, val in template.items():
        if isinstance(val, str):
            result[key] = _resolve_body_value(val, context)
        elif isinstance(val, dict):
            result[key] = _resolve_body_template(val, context)
        elif isinstance(val, list):
            result[key] = [
                _resolve_body_template(item, context) if isinstance(item, dict)
                else _resolve_body_value(item, context) if isinstance(item, str)
                else item
                for item in val
            ]
        else:
            result[key] = val
    return result


def _resolve_body_value(template: str, context: dict):
    """Resolve a template string for a JSON body value.

    If the entire value is a single ``{{path}}`` placeholder that resolves to
    a dict or list, return the object directly (not stringified).  Otherwise
    fall back to normal string interpolation.
    """
    m = re.fullmatch(r"\{\{([\w.]+)\}\}", template.strip())
    if m:
        parts = m.group(1).split(".")
        val = context
        for part in parts:
            if isinstance(val, dict):
                val = val.get(part, "")
            else:
                return ""
        # Return dicts/lists as-is so they stay native JSON
        if isinstance(val, (dict, list)):
            return val
        return val if val is not None else ""
    return _resolve_template(template, context)


def _matches_filter(payload: dict, filter_def: dict) -> bool:
    """Check if event payload matches a trigger filter definition."""
    for key, expected in filter_def.items():
        actual = payload.get(key)
        if actual != expected:
            return False
    return True
