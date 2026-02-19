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
        "slug": "slack",
        "name": "Slack",
        "description": "Send notifications to Slack channels when tasks are created, updated, or completed.",
        "icon_url": "/integrations/slack.svg",
        "category": "messaging",
        "manifest": {
            "version": "1",
            "auth": {
                "type": "oauth2",
                "authorization_url": "https://slack.com/oauth/v2/authorize",
                "token_url": "https://slack.com/api/oauth.v2.access",
                "client_id": "",
                "client_secret": "",
                "scopes": ["chat:write", "channels:read"],
            },
            "config_schema": [
                {
                    "key": "channel",
                    "label": "Slack Channel",
                    "type": "text",
                    "required": True,
                    "placeholder": "#general",
                },
                {
                    "key": "notify_on_create",
                    "label": "Notify on task creation",
                    "type": "boolean",
                    "default": "true",
                },
                {
                    "key": "notify_on_complete",
                    "label": "Notify on task completion",
                    "type": "boolean",
                    "default": "true",
                },
            ],
            "triggers": [
                {"event": "task.created", "label": "Task created"},
                {"event": "task.status_changed", "filter": {"new_status": "done"}, "label": "Task completed"},
                {"event": "task.assigned", "label": "Task assigned"},
                {"event": "plan.updated", "label": "Plan updated"},
            ],
            "actions": [
                {
                    "key": "send_message",
                    "label": "Send Channel Message",
                    "method": "POST",
                    "url": "https://slack.com/api/chat.postMessage",
                    "headers": {
                        "Authorization": "Bearer {{credential.access_token}}",
                        "Content-Type": "application/json",
                    },
                    "body_template": {
                        "channel": "{{config.channel}}",
                        "text": "{{event.summary}}",
                        "unfurl_links": False,
                    },
                    "triggers": ["task.created", "task.status_changed", "task.assigned"],
                    "ai_description": "Sends a message to a Slack channel. Use this to notify team members about task updates.",
                    "ai_param_schema": {
                        "type": "object",
                        "properties": {
                            "message": {"type": "string", "description": "The message to send"},
                        },
                        "required": ["message"],
                    },
                },
            ],
            "rate_limit_per_minute": 30,
            "rate_limit_per_hour": 500,
        },
    },
    {
        "slug": "github",
        "name": "GitHub",
        "description": "Create and sync GitHub issues with plan tasks. Automatically create issues when tasks are created.",
        "icon_url": "/integrations/github.svg",
        "category": "dev_tools",
        "manifest": {
            "version": "1",
            "auth": {
                "type": "oauth2",
                "authorization_url": "https://github.com/login/oauth/authorize",
                "token_url": "https://github.com/login/oauth/access_token",
                "client_id": "",
                "client_secret": "",
                "scopes": ["repo"],
            },
            "config_schema": [
                {
                    "key": "repo_owner",
                    "label": "Repository Owner",
                    "type": "text",
                    "required": True,
                    "placeholder": "octocat",
                },
                {
                    "key": "repo_name",
                    "label": "Repository Name",
                    "type": "text",
                    "required": True,
                    "placeholder": "hello-world",
                },
                {
                    "key": "auto_create_issues",
                    "label": "Auto-create issues for new tasks",
                    "type": "boolean",
                    "default": "false",
                },
            ],
            "triggers": [
                {"event": "task.created", "label": "Task created"},
                {"event": "task.status_changed", "filter": {"new_status": "done"}, "label": "Task completed"},
            ],
            "actions": [
                {
                    "key": "create_issue",
                    "label": "Create GitHub Issue",
                    "method": "POST",
                    "url": "https://api.github.com/repos/{{config.repo_owner}}/{{config.repo_name}}/issues",
                    "headers": {
                        "Authorization": "Bearer {{credential.access_token}}",
                        "Accept": "application/vnd.github.v3+json",
                    },
                    "body_template": {
                        "title": "{{task.title}}",
                        "body": "Created from Plot plan.\n\nStatus: {{task.status}}",
                    },
                    "triggers": ["task.created"],
                    "ai_description": "Creates a GitHub issue in the connected repository.",
                    "ai_param_schema": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string", "description": "Issue title"},
                            "body": {"type": "string", "description": "Issue body (markdown)"},
                            "labels": {"type": "array", "items": {"type": "string"}, "description": "Labels to apply"},
                        },
                        "required": ["title"],
                    },
                },
                {
                    "key": "close_issue",
                    "label": "Close GitHub Issue",
                    "method": "PATCH",
                    "url": "https://api.github.com/repos/{{config.repo_owner}}/{{config.repo_name}}/issues/{{params.issue_number}}",
                    "headers": {
                        "Authorization": "Bearer {{credential.access_token}}",
                        "Accept": "application/vnd.github.v3+json",
                    },
                    "body_template": {
                        "state": "closed",
                    },
                    "triggers": ["task.status_changed"],
                },
            ],
            "rate_limit_per_minute": 30,
            "rate_limit_per_hour": 500,
        },
    },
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
                        {"value": "plan.updated", "label": "Plan Updated"},
                    ],
                },
            ],
            "triggers": [
                {"event": "task.created", "label": "Task created"},
                {"event": "task.updated", "label": "Task updated"},
                {"event": "task.status_changed", "label": "Task status changed"},
                {"event": "task.assigned", "label": "Task assigned"},
                {"event": "task.deleted", "label": "Task deleted"},
                {"event": "plan.updated", "label": "Plan updated"},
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
                        "plan": "{{plan}}",
                    },
                    "triggers": [
                        "task.created", "task.updated", "task.status_changed",
                        "task.assigned", "task.deleted", "plan.updated",
                    ],
                },
            ],
            "rate_limit_per_minute": 60,
            "rate_limit_per_hour": 1000,
        },
    },
    {
        "slug": "discord",
        "name": "Discord",
        "description": "Send rich embed notifications to a Discord channel via webhook URL.",
        "icon_url": "/integrations/discord.svg",
        "category": "messaging",
        "manifest": {
            "version": "1",
            "auth": {"type": "none"},
            "config_schema": [
                {
                    "key": "webhook_url",
                    "label": "Discord Webhook URL",
                    "type": "text",
                    "required": True,
                    "placeholder": "https://discord.com/api/webhooks/...",
                },
            ],
            "triggers": [
                {"event": "task.created", "label": "Task created"},
                {"event": "task.status_changed", "filter": {"new_status": "done"}, "label": "Task completed"},
                {"event": "plan.updated", "label": "Plan updated"},
            ],
            "actions": [
                {
                    "key": "send_embed",
                    "label": "Send Discord Embed",
                    "method": "POST",
                    "url": "{{config.webhook_url}}",
                    "headers": {"Content-Type": "application/json"},
                    "body_template": {
                        "embeds": [
                            {
                                "title": "{{event.summary}}",
                                "description": "Event: {{event.event_type}}",
                                "color": 5814783,
                                "footer": {"text": "Plot Integration"},
                            }
                        ],
                    },
                    "triggers": ["task.created", "task.status_changed", "plan.updated"],
                    "ai_description": "Sends a message to a Discord channel via webhook.",
                    "ai_param_schema": {
                        "type": "object",
                        "properties": {
                            "message": {"type": "string", "description": "The message to send"},
                        },
                        "required": ["message"],
                    },
                },
            ],
            "rate_limit_per_minute": 30,
            "rate_limit_per_hour": 500,
        },
    },
    {
        "slug": "email",
        "name": "Email Notification",
        "description": "Send email notifications when important events happen in your plan.",
        "icon_url": "/integrations/email.svg",
        "category": "general",
        "manifest": {
            "version": "1",
            "auth": {"type": "none"},
            "config_schema": [
                {
                    "key": "recipient_email",
                    "label": "Recipient Email",
                    "type": "text",
                    "required": True,
                    "placeholder": "team@example.com",
                },
                {
                    "key": "notify_on_complete",
                    "label": "Notify on task completion",
                    "type": "boolean",
                    "default": "true",
                },
            ],
            "triggers": [
                {"event": "task.status_changed", "filter": {"new_status": "done"}, "label": "Task completed"},
                {"event": "plan.completed", "label": "Plan completed"},
            ],
            "actions": [
                {
                    "key": "send_email",
                    "label": "Send Email",
                    "method": "POST",
                    "url": "internal://email",
                    "headers": {},
                    "body_template": {
                        "to": "{{config.recipient_email}}",
                        "subject": "Plot: {{event.summary}}",
                        "body": "{{event.summary}}\n\nEvent: {{event.event_type}}",
                    },
                    "triggers": ["task.status_changed", "plan.completed"],
                },
            ],
            "rate_limit_per_minute": 10,
            "rate_limit_per_hour": 100,
        },
    },
]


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

    await db.commit()
    logger.info("Seeded %d integration providers", len(BUILT_IN_PROVIDERS))
