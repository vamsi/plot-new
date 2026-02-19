"""AI bridge — discovers active integrations and generates tool definitions for ChatAgent."""
import logging
from uuid import UUID

from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.integration_instance import IntegrationInstance
from app.models.integration_provider import IntegrationProvider
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator

logger = logging.getLogger(__name__)


async def get_available_integration_tools(
    db: AsyncSession,
    plot_id: UUID,
    user_id: UUID,
) -> list[dict]:
    """Query active integrations and return tool definitions from manifests.

    Returns a list of dicts with:
    - tool_name: "integration.{provider_slug}.{action_key}"
    - description: from action.ai_description
    - param_schema: from action.ai_param_schema
    - instance_id: UUID of the matching instance
    - provider_slug: str
    - action_key: str
    """
    # Find active instances for this user+plot (or user-level defaults)
    result = await db.execute(
        select(IntegrationInstance, IntegrationProvider)
        .join(IntegrationProvider, IntegrationInstance.provider_id == IntegrationProvider.id)
        .where(
            IntegrationInstance.user_id == user_id,
            IntegrationInstance.is_active == True,
            IntegrationProvider.is_active == True,
            or_(
                IntegrationInstance.plot_id == plot_id,
                IntegrationInstance.plot_id.is_(None),
            ),
        )
    )
    rows = result.all()

    # Deduplicate: plot-level wins over user-level for same provider
    best: dict[UUID, tuple[IntegrationInstance, IntegrationProvider]] = {}
    for instance, provider in rows:
        existing = best.get(provider.id)
        if existing is None:
            best[provider.id] = (instance, provider)
        elif instance.plot_id is not None and existing[0].plot_id is None:
            best[provider.id] = (instance, provider)

    tools = []
    for instance, provider in best.values():
        manifest = provider.manifest or {}
        actions = manifest.get("actions", [])
        for action in actions:
            ai_desc = action.get("ai_description")
            ai_schema = action.get("ai_param_schema")
            if not ai_desc or not ai_schema:
                continue  # Only expose actions with AI metadata

            tool_name = f"integration.{provider.slug}.{action['key']}"
            tools.append({
                "tool_name": tool_name,
                "description": ai_desc,
                "param_schema": ai_schema,
                "instance_id": instance.id,
                "provider_slug": provider.slug,
                "action_key": action["key"],
            })

    return tools


def build_integration_prompt_block(tools: list[dict]) -> str:
    """Generate system prompt text describing available integration actions.

    Returns empty string if no tools are available.
    """
    if not tools:
        return ""

    lines = [
        "",
        "═══════════════════════════════════════",
        "INTEGRATIONS",
        "═══════════════════════════════════════",
        "",
        "The user has active integrations. You can trigger these actions:",
        "",
    ]

    for i, tool in enumerate(tools, 1):
        lines.append(f"{len(lines) - 6}. {tool['tool_name']} — {tool['description']}")
        schema = tool.get("param_schema", {})
        props = schema.get("properties", {})
        required = schema.get("required", [])
        if props:
            param_parts = []
            for key, spec in props.items():
                req = " (required)" if key in required else ""
                desc = spec.get("description", "")
                param_parts.append(f'"{key}": {spec.get("type", "string")}{req} — {desc}')
            lines.append(f'   params: {{{", ".join(param_parts)}}}')
        lines.append("")

    lines.append(
        "To trigger an integration, include an action with the full tool_name "
        '(e.g., "integration.slack.send_message") and appropriate params.'
    )
    lines.append(
        "You NEVER see credentials — they are handled automatically. "
        "Only include user-facing parameters."
    )

    return "\n".join(lines)
