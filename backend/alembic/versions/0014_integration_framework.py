"""Add integration framework tables.

Creates integration_providers, integration_instances, integration_credentials,
domain_events, and webhook_deliveries tables.

Revision ID: 0014
Revises: 0013
"""

import uuid
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID, JSONB

# revision identifiers
revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


# ---------------------------------------------------------------------------
# Helpers – idempotency checks
# ---------------------------------------------------------------------------

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()

    # 1. integration_providers
    if not _table_exists(conn, "integration_providers"):
        op.create_table(
            "integration_providers",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("slug", sa.String(80), unique=True, nullable=False, index=True),
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("description", sa.Text, nullable=True),
            sa.Column("icon_url", sa.String(500), nullable=True),
            sa.Column("category", sa.String(50), nullable=False, server_default="general"),
            sa.Column("manifest", JSONB, nullable=False, server_default="{}"),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
            sa.Column("is_built_in", sa.Boolean, nullable=False, server_default=sa.text("true")),
        )

    # 2. integration_instances
    if not _table_exists(conn, "integration_instances"):
        op.create_table(
            "integration_instances",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("provider_id", UUID(as_uuid=True), sa.ForeignKey("integration_providers.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("plan_id", UUID(as_uuid=True), sa.ForeignKey("plans.id", ondelete="CASCADE"), nullable=True, index=True),
            sa.Column("config", JSONB, nullable=False, server_default="{}"),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
            sa.Column("last_triggered_at", sa.DateTime, nullable=True),
            sa.Column("error_count", sa.Integer, nullable=False, server_default=sa.text("0")),
            sa.Column("last_error", sa.String(500), nullable=True),
        )
        op.create_unique_constraint(
            "uq_instance_user_provider_plan",
            "integration_instances",
            ["user_id", "provider_id", "plan_id"],
        )
        op.create_index("ix_instance_user_active", "integration_instances", ["user_id", "is_active"])
        op.create_index("ix_instance_plan_active", "integration_instances", ["plan_id", "is_active"])

    # 3. integration_credentials
    if not _table_exists(conn, "integration_credentials"):
        op.create_table(
            "integration_credentials",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("instance_id", UUID(as_uuid=True), sa.ForeignKey("integration_instances.id", ondelete="CASCADE"), unique=True, nullable=False, index=True),
            sa.Column("auth_type", sa.String(20), nullable=False, server_default="none"),
            sa.Column("encrypted_data", sa.Text, nullable=True),
            sa.Column("token_expires_at", sa.DateTime, nullable=True),
        )

    # 4. domain_events
    if not _table_exists(conn, "domain_events"):
        op.create_table(
            "domain_events",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("event_type", sa.String(80), nullable=False, index=True),
            sa.Column("plan_id", UUID(as_uuid=True), sa.ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("task_id", UUID(as_uuid=True), sa.ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("payload", JSONB, nullable=False, server_default="{}"),
            sa.Column("is_dispatched", sa.Boolean, nullable=False, server_default=sa.text("false")),
            sa.Column("dispatch_count", sa.Integer, nullable=False, server_default=sa.text("0")),
        )
        op.create_index("ix_domain_events_dispatch", "domain_events", ["is_dispatched", "created_at"])
        op.create_index("ix_domain_events_plan_type", "domain_events", ["plan_id", "event_type"])

    # 5. webhook_deliveries
    if not _table_exists(conn, "webhook_deliveries"):
        op.create_table(
            "webhook_deliveries",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("event_id", UUID(as_uuid=True), sa.ForeignKey("domain_events.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("instance_id", UUID(as_uuid=True), sa.ForeignKey("integration_instances.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("url", sa.String(2000), nullable=False),
            sa.Column("method", sa.String(10), nullable=False, server_default="POST"),
            sa.Column("request_body", JSONB, nullable=True),
            sa.Column("response_status_code", sa.Integer, nullable=True),
            sa.Column("response_body", sa.Text, nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
            sa.Column("attempt_count", sa.Integer, nullable=False, server_default=sa.text("0")),
            sa.Column("max_attempts", sa.Integer, nullable=False, server_default=sa.text("5")),
            sa.Column("next_retry_at", sa.DateTime, nullable=True),
            sa.Column("duration_ms", sa.Integer, nullable=True),
        )
        op.create_index("ix_delivery_status_retry", "webhook_deliveries", ["status", "next_retry_at"])
        op.create_index("ix_delivery_instance_created", "webhook_deliveries", ["instance_id", "created_at"])


def downgrade() -> None:
    conn = op.get_bind()

    # Drop tables in reverse dependency order
    if _table_exists(conn, "webhook_deliveries"):
        op.drop_table("webhook_deliveries")
    if _table_exists(conn, "domain_events"):
        op.drop_table("domain_events")
    if _table_exists(conn, "integration_credentials"):
        op.drop_table("integration_credentials")
    if _table_exists(conn, "integration_instances"):
        op.drop_table("integration_instances")
    if _table_exists(conn, "integration_providers"):
        op.drop_table("integration_providers")
