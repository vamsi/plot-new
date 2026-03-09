"""Hierarchical agents — role, system agents, invocations.

Revision ID: 0036
Revises: 0035
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # ── 1. Add columns to custom_agents ──────────────────────────────

    if _table_exists(conn, "custom_agents"):
        for col_name, col_sql in [
            ("role",
             "ALTER TABLE custom_agents ADD COLUMN role VARCHAR(30) DEFAULT 'custom' NOT NULL"),
            ("is_system",
             "ALTER TABLE custom_agents ADD COLUMN is_system BOOLEAN DEFAULT false"),
            ("plot_id",
             "ALTER TABLE custom_agents ADD COLUMN plot_id UUID REFERENCES plots(id) ON DELETE CASCADE"),
            ("can_be_invoked",
             "ALTER TABLE custom_agents ADD COLUMN can_be_invoked BOOLEAN DEFAULT true"),
            ("invocable_by",
             "ALTER TABLE custom_agents ADD COLUMN invocable_by JSONB DEFAULT '[]'::jsonb"),
            ("agent_description",
             "ALTER TABLE custom_agents ADD COLUMN agent_description TEXT"),
            ("max_depth",
             "ALTER TABLE custom_agents ADD COLUMN max_depth INTEGER DEFAULT 3"),
        ]:
            if not _column_exists(conn, "custom_agents", col_name):
                conn.execute(text(col_sql))

        # Index on custom_agents.plot_id
        if not _index_exists(conn, "ix_custom_agents_plot_id"):
            conn.execute(text(
                "CREATE INDEX ix_custom_agents_plot_id ON custom_agents(plot_id)"
            ))

    # ── 2. Add columns to agent_runs ─────────────────────────────────

    if _table_exists(conn, "agent_runs"):
        for col_name, col_sql in [
            ("root_run_id",
             "ALTER TABLE agent_runs ADD COLUMN root_run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL"),
            ("parent_run_id",
             "ALTER TABLE agent_runs ADD COLUMN parent_run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL"),
            ("invocation_depth",
             "ALTER TABLE agent_runs ADD COLUMN invocation_depth INTEGER DEFAULT 0"),
            ("invocation_input",
             "ALTER TABLE agent_runs ADD COLUMN invocation_input JSONB"),
            ("invocation_output",
             "ALTER TABLE agent_runs ADD COLUMN invocation_output JSONB"),
            ("token_budget",
             "ALTER TABLE agent_runs ADD COLUMN token_budget INTEGER"),
        ]:
            if not _column_exists(conn, "agent_runs", col_name):
                conn.execute(text(col_sql))

    # ── 3. Create agent_invocations table ────────────────────────────

    if not _table_exists(conn, "agent_invocations"):
        conn.execute(text("""
            CREATE TABLE agent_invocations (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                caller_run_id UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
                callee_run_id UUID REFERENCES agent_runs(id) ON DELETE CASCADE,
                callee_agent_id UUID NOT NULL REFERENCES custom_agents(id) ON DELETE CASCADE,
                task_description TEXT NOT NULL,
                context JSONB DEFAULT '{}'::jsonb,
                result JSONB,
                status VARCHAR(20) DEFAULT 'pending' NOT NULL,
                depth INTEGER NOT NULL,
                token_budget INTEGER,
                tokens_used INTEGER DEFAULT 0,
                timeout_seconds INTEGER DEFAULT 120,
                completed_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
                updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
            )
        """))
        conn.execute(text(
            "CREATE INDEX ix_agent_invocations_caller ON agent_invocations(caller_run_id)"
        ))
        conn.execute(text(
            "CREATE INDEX ix_agent_invocations_callee ON agent_invocations(callee_run_id)"
        ))


def downgrade() -> None:
    conn = op.get_bind()

    # Drop agent_invocations table
    if _table_exists(conn, "agent_invocations"):
        op.drop_table("agent_invocations")

    # Drop new columns from agent_runs
    if _table_exists(conn, "agent_runs"):
        for col in ["root_run_id", "parent_run_id", "invocation_depth",
                     "invocation_input", "invocation_output", "token_budget"]:
            if _column_exists(conn, "agent_runs", col):
                op.drop_column("agent_runs", col)

    # Drop new columns from custom_agents
    if _table_exists(conn, "custom_agents"):
        if _index_exists(conn, "ix_custom_agents_plot_id"):
            op.drop_index("ix_custom_agents_plot_id", table_name="custom_agents")

        for col in ["role", "is_system", "plot_id", "can_be_invoked",
                     "invocable_by", "agent_description", "max_depth"]:
            if _column_exists(conn, "custom_agents", col):
                op.drop_column("custom_agents", col)
