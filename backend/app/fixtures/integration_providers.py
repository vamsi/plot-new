"""Built-in integration provider manifests and seeding."""
import logging
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.integration_provider import IntegrationProvider

logger = logging.getLogger(__name__)


# =============================================================================
# BUILT-IN PROVIDER MANIFESTS
# =============================================================================

BUILT_IN_PROVIDERS = [
    {
        "slug": "webhook",
        "name": "Generic Webhook",
        "description": "Send JSON payloads to any URL when events occur. Works with Zapier, Make, n8n, and custom endpoints.",
        "icon_url": "/integrations/webhook.svg",
        "category": "general",
        "manifest": {
            "version": "1",
            "auth": {"type": "none"},
            "config_schema": [
                {
                    "key": "webhook_url",
                    "label": "Webhook URL",
                    "type": "text",
                    "required": True,
                    "placeholder": "https://hooks.example.com/...",
                },
                {
                    "key": "webhook_secret",
                    "label": "Webhook Secret (for signature verification)",
                    "type": "text",
                    "required": False,
                    "placeholder": "Optional HMAC secret",
                },
                {
                    "key": "events",
                    "label": "Events to send",
                    "type": "multi_select",
                    "options": [
                        {"value": "task.created", "label": "Task Created"},
                        {"value": "task.updated", "label": "Task Updated"},
                        {"value": "task.status_changed", "label": "Task Status Changed"},
                        {"value": "task.deleted", "label": "Task Deleted"},
                        {"value": "plot.updated", "label": "Plan Updated"},
                    ],
                },
            ],
            "triggers": [
                {"event": "task.created", "label": "Task created"},
                {"event": "task.updated", "label": "Task updated"},
                {"event": "task.status_changed", "label": "Task status changed"},
                {"event": "task.assigned", "label": "Task assigned"},
                {"event": "task.deleted", "label": "Task deleted"},
                {"event": "plot.updated", "label": "Plot updated"},
            ],
            "actions": [
                {
                    "key": "send_webhook",
                    "label": "Send Webhook",
                    "method": "POST",
                    "url": "{{config.webhook_url}}",
                    "headers": {
                        "Content-Type": "application/json",
                        "X-Webhook-Signature": "{{computed.hmac_signature}}",
                    },
                    "body_template": {
                        "event_type": "{{event.event_type}}",
                        "timestamp": "{{event.timestamp}}",
                        "task": "{{task}}",
                        "plot": "{{plot}}",
                    },
                    "triggers": [
                        "task.created", "task.updated", "task.status_changed",
                        "task.assigned", "task.deleted", "plot.updated",
                    ],
                },
            ],
        },
    },
]

# Slugs that are currently active — used to deactivate stale providers
_ACTIVE_SLUGS = {p["slug"] for p in BUILT_IN_PROVIDERS}


async def seed_providers(db: AsyncSession) -> None:
    """Seed built-in providers. Upserts by slug — safe to call repeatedly."""
    for provider_data in BUILT_IN_PROVIDERS:
        result = await db.execute(
            select(IntegrationProvider).where(
                IntegrationProvider.slug == provider_data["slug"]
            )
        )
        existing = result.scalar_one_or_none()

        if existing:
            # Update manifest and metadata for existing providers
            existing.name = provider_data["name"]
            existing.description = provider_data["description"]
            existing.icon_url = provider_data["icon_url"]
            existing.category = provider_data["category"]
            existing.manifest = provider_data["manifest"]
            existing.is_built_in = True
            existing.is_active = True
        else:
            provider = IntegrationProvider(
                slug=provider_data["slug"],
                name=provider_data["name"],
                description=provider_data["description"],
                icon_url=provider_data["icon_url"],
                category=provider_data["category"],
                manifest=provider_data["manifest"],
                is_active=True,
                is_built_in=True,
            )
            db.add(provider)

    # Deactivate stale built-in providers that are no longer in the list
    result = await db.execute(
        select(IntegrationProvider).where(
            IntegrationProvider.is_built_in == True,
            IntegrationProvider.slug.notin_(_ACTIVE_SLUGS),
        )
    )
    for stale in result.scalars().all():
        stale.is_active = False

    await db.commit()
    logger.info("Seeded %d integration providers", len(BUILT_IN_PROVIDERS))
