"""Agent memory entries table.

Revision ID: 0034
Revises: 0033
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "agent_memory_entries"):
        conn.execute(text("""
            CREATE TABLE agent_memory_entries (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                agent_id UUID NOT NULL REFERENCES custom_agents(id) ON DELETE CASCADE,
                plot_id UUID REFERENCES plots(id) ON DELETE CASCADE,
                memory_type VARCHAR(30) NOT NULL,
                content TEXT NOT NULL,
                metadata JSONB DEFAULT '{}',
                superseded_by_id UUID REFERENCES agent_memory_entries(id) ON DELETE SET NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_agent_memory_entries_agent_id ON agent_memory_entries(agent_id)"))
        conn.execute(text("CREATE INDEX ix_agent_memory_entries_agent_plot ON agent_memory_entries(agent_id, plot_id)"))


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "agent_memory_entries"):
        op.drop_table("agent_memory_entries")
