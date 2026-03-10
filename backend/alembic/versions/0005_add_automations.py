"""Add automations and automation_runs tables.

Revision ID: 0005
Revises: 0004
Create Date: 2026-03-10
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    # ── automations table ──
    if not _table_exists(conn, "automations"):
        op.create_table(
            "automations",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("plot_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="CASCADE"), nullable=False),
            sa.Column("created_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("icon", sa.String(10), server_default="\u2699\ufe0f"),
            sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("true")),
            sa.Column("template_key", sa.String(50), server_default="custom", nullable=False),
            sa.Column("trigger_type", sa.String(20), server_default="manual", nullable=False),
            sa.Column("trigger_config", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb")),
            sa.Column("prompt", sa.Text(), server_default=""),
            sa.Column("next_scheduled_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("run_count", sa.Integer(), server_default=sa.text("0")),
            sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_status", sa.String(20), nullable=True),
            sa.Column("max_actions", sa.Integer(), server_default=sa.text("15")),
            sa.Column("max_tokens", sa.Integer(), server_default=sa.text("30000")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_automations_plot_id", "automations", ["plot_id"])
        op.create_index("ix_automations_created_by", "automations", ["created_by_id"])
        op.create_index("ix_automations_next_scheduled", "automations", ["next_scheduled_at"])

    # ── automation_runs table ──
    if not _table_exists(conn, "automation_runs"):
        op.create_table(
            "automation_runs",
            sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("automation_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("automations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("status", sa.String(20), server_default="running", nullable=False),
            sa.Column("trigger_type", sa.String(20), nullable=False),
            sa.Column("actions_taken", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb")),
            sa.Column("result_summary", sa.Text(), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("tokens_used", sa.Integer(), server_default=sa.text("0")),
            sa.Column("run_steps", postgresql.JSONB(), server_default=sa.text("'[]'::jsonb")),
            sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_automation_runs_automation_id", "automation_runs", ["automation_id"])

    # ── Drop old agent tables (order matters due to FK constraints) ──
    for table in [
        "agent_memory_entries",
        "agent_pending_actions",
        "agent_invocations",
        "agent_runs",
        "custom_agents",
    ]:
        if _table_exists(conn, table):
            op.drop_table(table)


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "automation_runs"):
        op.drop_table("automation_runs")
    if _table_exists(conn, "automations"):
        op.drop_table("automations")
