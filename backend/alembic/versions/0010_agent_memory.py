"""Add agent_memories table for AI preference learning.

Revision ID: 0010
Revises: 0009
"""
from alembic import op
from sqlalchemy import inspect, text
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "agent_memories"):
        op.create_table(
            "agent_memories",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="CASCADE"), nullable=True),
            sa.Column("category", sa.String(50), nullable=False),
            sa.Column("key", sa.String(200), nullable=False),
            sa.Column("value", JSONB, nullable=False),
            sa.Column("confidence", sa.Float, nullable=False, server_default="0.5"),
        )
        op.create_index("ix_agent_memories_user_id", "agent_memories", ["user_id"])
        op.create_index("ix_agent_memories_plot_id", "agent_memories", ["plot_id"])
        op.create_index("ix_agent_memories_user_plot", "agent_memories", ["user_id", "plot_id"])
        op.create_index("ix_agent_memories_user_category", "agent_memories", ["user_id", "category"])


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "agent_memories"):
        op.drop_table("agent_memories")
