"""Create integration tables and drop integration_credentials.

Revision ID: 0007
Revises: 0006
Create Date: 2026-02-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    # ---- integration_providers ----
    if not _table_exists(conn, "integration_providers"):
        op.create_table(
            "integration_providers",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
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

    # ---- integration_instances ----
    if not _table_exists(conn, "integration_instances"):
        op.create_table(
            "integration_instances",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("provider_id", UUID(as_uuid=True), sa.ForeignKey("integration_providers.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="CASCADE"), nullable=True, index=True),
            sa.Column("config", JSONB, nullable=False, server_default="{}"),
            sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
            sa.Column("last_triggered_at", sa.DateTime, nullable=True),
            sa.Column("error_count", sa.Integer, nullable=False, server_default=sa.text("0")),
            sa.Column("last_error", sa.String(500), nullable=True),
            sa.UniqueConstraint("user_id", "provider_id", "plot_id", name="uq_instance_user_provider_plot"),
            sa.Index("ix_instance_user_active", "user_id", "is_active"),
            sa.Index("ix_instance_plot_active", "plot_id", "is_active"),
        )

    # ---- domain_events ----
    if not _table_exists(conn, "domain_events"):
        op.create_table(
            "domain_events",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("event_type", sa.String(80), nullable=False, index=True),
            sa.Column("plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("task_id", UUID(as_uuid=True), sa.ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("payload", JSONB, nullable=False, server_default="{}"),
            sa.Column("is_dispatched", sa.Boolean, nullable=False, server_default=sa.text("false")),
            sa.Column("dispatch_count", sa.Integer, nullable=False, server_default=sa.text("0")),
            sa.Index("ix_domain_events_dispatch", "is_dispatched", "created_at"),
            sa.Index("ix_domain_events_plot_type", "plot_id", "event_type"),
        )

    # ---- webhook_deliveries ----
    if not _table_exists(conn, "webhook_deliveries"):
        op.create_table(
            "webhook_deliveries",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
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
            sa.Index("ix_delivery_status_retry", "status", "next_retry_at"),
            sa.Index("ix_delivery_instance_created", "instance_id", "created_at"),
        )

    # ---- Drop integration_credentials (no longer needed) ----
    if _table_exists(conn, "integration_credentials"):
        op.drop_table("integration_credentials")


def downgrade() -> None:
    conn = op.get_bind()

    # Re-create integration_credentials if needed
    if not _table_exists(conn, "integration_credentials"):
        op.create_table(
            "integration_credentials",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("instance_id", UUID(as_uuid=True), sa.ForeignKey("integration_instances.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("auth_type", sa.String(30), nullable=False, server_default="none"),
            sa.Column("encrypted_data", sa.Text, nullable=True),
            sa.Column("token_expires_at", sa.DateTime, nullable=True),
        )
