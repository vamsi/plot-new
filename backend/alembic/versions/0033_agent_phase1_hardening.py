"""Agent Phase 1 hardening — guardrails, run_steps, trigger_config, approval.

Revision ID: 0033
Revises: 0032
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "custom_agents"):
        return

    # Guardrail columns on custom_agents
    for col_name, col_sql in [
        ("max_actions_per_run", "ALTER TABLE custom_agents ADD COLUMN max_actions_per_run INTEGER DEFAULT 20"),
        ("max_runs_per_hour", "ALTER TABLE custom_agents ADD COLUMN max_runs_per_hour INTEGER DEFAULT 30"),
        ("max_tokens_per_run", "ALTER TABLE custom_agents ADD COLUMN max_tokens_per_run INTEGER DEFAULT 50000"),
        ("trigger_config", "ALTER TABLE custom_agents ADD COLUMN trigger_config JSONB DEFAULT '[]'"),
        ("requires_approval", "ALTER TABLE custom_agents ADD COLUMN requires_approval JSONB DEFAULT '[]'"),
        ("next_scheduled_at", "ALTER TABLE custom_agents ADD COLUMN next_scheduled_at TIMESTAMPTZ"),
    ]:
        if not _column_exists(conn, "custom_agents", col_name):
            conn.execute(text(col_sql))

    # run_steps column on agent_runs
    if _table_exists(conn, "agent_runs"):
        if not _column_exists(conn, "agent_runs", "run_steps"):
            conn.execute(text("ALTER TABLE agent_runs ADD COLUMN run_steps JSONB DEFAULT '[]'"))


def downgrade() -> None:
    conn = op.get_bind()

    if _table_exists(conn, "agent_runs"):
        if _column_exists(conn, "agent_runs", "run_steps"):
            op.drop_column("agent_runs", "run_steps")

    if _table_exists(conn, "custom_agents"):
        for col in ["max_actions_per_run", "max_runs_per_hour", "max_tokens_per_run",
                     "trigger_config", "requires_approval", "next_scheduled_at"]:
            if _column_exists(conn, "custom_agents", col):
                op.drop_column("custom_agents", col)
