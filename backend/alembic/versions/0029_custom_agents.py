"""Custom agents — user-defined agents with webhook triggers.

Revision ID: 0029
Revises: 0028
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0029"
down_revision = "0028"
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


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "custom_agents"):
        # Fresh DB — create both tables
        conn.execute(text("""
            CREATE TABLE custom_agents (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name VARCHAR(200) NOT NULL,
                description VARCHAR(1000),
                icon VARCHAR(10) DEFAULT '\U0001f916',
                plot_ids JSONB DEFAULT '[]',
                created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                instructions TEXT DEFAULT '',
                model VARCHAR(100),
                enabled_tools JSONB DEFAULT '[]',
                trigger_type VARCHAR(20) NOT NULL DEFAULT 'webhook',
                is_enabled BOOLEAN DEFAULT TRUE,
                webhook_token VARCHAR(64) NOT NULL UNIQUE,
                execution_count INTEGER DEFAULT 0,
                last_executed_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))

        conn.execute(text("""
            CREATE TABLE agent_executions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                agent_id UUID NOT NULL REFERENCES custom_agents(id) ON DELETE CASCADE,
                status VARCHAR(20) NOT NULL DEFAULT 'running',
                trigger_payload JSONB,
                actions_taken JSONB DEFAULT '[]',
                result_summary TEXT,
                error_message TEXT,
                tokens_used INTEGER DEFAULT 0,
                started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                finished_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
    else:
        # Table exists — fix schema drift from create_all with older model
        # Old model had plot_id (singular UUID FK), new model has plot_ids (JSONB array)
        if _column_exists(conn, "custom_agents", "plot_id") and not _column_exists(conn, "custom_agents", "plot_ids"):
            # Drop FK constraint on plot_id if it exists
            if _constraint_exists(conn, "custom_agents", "custom_agents_plot_id_fkey"):
                conn.execute(text("ALTER TABLE custom_agents DROP CONSTRAINT custom_agents_plot_id_fkey"))
            # Convert: add plot_ids JSONB, migrate data, drop plot_id
            conn.execute(text("ALTER TABLE custom_agents ADD COLUMN plot_ids JSONB DEFAULT '[]'"))
            # Migrate existing plot_id values into plot_ids array
            conn.execute(text("""
                UPDATE custom_agents
                SET plot_ids = CASE
                    WHEN plot_id IS NOT NULL THEN jsonb_build_array(plot_id::text)
                    ELSE '[]'::jsonb
                END
            """))
            conn.execute(text("ALTER TABLE custom_agents DROP COLUMN plot_id"))

        # Ensure plot_ids column exists (covers edge cases)
        if not _column_exists(conn, "custom_agents", "plot_ids"):
            conn.execute(text("ALTER TABLE custom_agents ADD COLUMN plot_ids JSONB DEFAULT '[]'"))

        # Ensure agent_executions table exists
        if not _table_exists(conn, "agent_executions"):
            conn.execute(text("""
                CREATE TABLE agent_executions (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    agent_id UUID NOT NULL REFERENCES custom_agents(id) ON DELETE CASCADE,
                    status VARCHAR(20) NOT NULL DEFAULT 'running',
                    trigger_payload JSONB,
                    actions_taken JSONB DEFAULT '[]',
                    result_summary TEXT,
                    error_message TEXT,
                    tokens_used INTEGER DEFAULT 0,
                    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    finished_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )
            """))

    # Ensure indexes exist (idempotent)
    for idx_name, idx_sql in [
        ("ix_custom_agents_webhook_token", "CREATE UNIQUE INDEX ix_custom_agents_webhook_token ON custom_agents(webhook_token)"),
        ("ix_custom_agents_created_by", "CREATE INDEX ix_custom_agents_created_by ON custom_agents(created_by_id)"),
        ("ix_agent_executions_agent_id", "CREATE INDEX ix_agent_executions_agent_id ON agent_executions(agent_id)"),
    ]:
        if not _index_exists(conn, idx_name):
            conn.execute(text(idx_sql))


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "agent_executions"):
        op.drop_table("agent_executions")
    if _table_exists(conn, "custom_agents"):
        op.drop_table("custom_agents")
