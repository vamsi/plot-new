"""Agent pending actions — approval workflow.

Revision ID: 0035
Revises: 0034
"""
from alembic import op
from sqlalchemy import inspect, text

revision = "0035"
down_revision = "0034"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "agent_pending_actions"):
        conn.execute(text("""
            CREATE TABLE agent_pending_actions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                run_id UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
                agent_id UUID NOT NULL REFERENCES custom_agents(id) ON DELETE CASCADE,
                tool_name VARCHAR(50) NOT NULL,
                tool_args JSONB DEFAULT '{}',
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                reviewed_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
                reviewed_at TIMESTAMPTZ,
                result JSONB,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_agent_pending_actions_agent_id ON agent_pending_actions(agent_id)"))
        conn.execute(text("CREATE INDEX ix_agent_pending_actions_status ON agent_pending_actions(status)"))


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "agent_pending_actions"):
        op.drop_table("agent_pending_actions")
