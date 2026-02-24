"""Seed MCP integration providers

Revision ID: 0009
Revises: 0008
Create Date: 2026-02-24
"""
from alembic import op
from sqlalchemy import inspect, text

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


MCP_PROVIDERS = [
    {
        "slug": "mcp-custom",
        "name": "Custom MCP Server",
        "description": "Connect to any MCP-compatible server to give AI agents access to external tools and data.",
        "icon_url": None,
        "category": "mcp",
        "is_active": True,
        "is_built_in": True,
    },
    {
        "slug": "mcp-linear",
        "name": "Linear (MCP)",
        "description": "Connect to Linear's MCP server for issue tracking and project management data.",
        "icon_url": None,
        "category": "mcp",
        "is_active": True,
        "is_built_in": True,
    },
    {
        "slug": "mcp-github",
        "name": "GitHub (MCP)",
        "description": "Connect to GitHub's MCP server for repository, issue, and PR data.",
        "icon_url": None,
        "category": "mcp",
        "is_active": True,
        "is_built_in": True,
    },
    {
        "slug": "mcp-slack",
        "name": "Slack (MCP)",
        "description": "Connect to Slack's MCP server for channel and message data.",
        "icon_url": None,
        "category": "mcp",
        "is_active": True,
        "is_built_in": True,
    },
]


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "integration_providers"):
        return

    for provider in MCP_PROVIDERS:
        # Check if already exists (idempotent)
        exists = conn.execute(
            text("SELECT 1 FROM integration_providers WHERE slug = :slug"),
            {"slug": provider["slug"]},
        ).scalar()

        if not exists:
            conn.execute(
                text(
                    "INSERT INTO integration_providers (id, slug, name, description, icon_url, category, manifest, is_active, is_built_in, created_at, updated_at) "
                    "VALUES (gen_random_uuid(), :slug, :name, :description, :icon_url, :category, CAST(:manifest AS jsonb), :is_active, :is_built_in, NOW(), NOW())"
                ),
                {
                    **provider,
                    "manifest": "{}",
                },
            )


def downgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "integration_providers"):
        return

    for provider in MCP_PROVIDERS:
        conn.execute(
            text("DELETE FROM integration_providers WHERE slug = :slug"),
            {"slug": provider["slug"]},
        )
