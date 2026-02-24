"""Make llm_usage.latency_ms NOT NULL (backfill existing NULLs with 0).

Revision ID: 0011
Revises: 0010
"""
from alembic import op
from sqlalchemy import inspect, text
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "llm_usage"):
        return

    if not _column_exists(conn, "llm_usage", "latency_ms"):
        # Column doesn't exist yet (fresh DB from create_all will have it as NOT NULL)
        op.add_column("llm_usage", sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"))
        return

    # Backfill NULLs → 0
    conn.execute(text("UPDATE llm_usage SET latency_ms = 0 WHERE latency_ms IS NULL"))

    # Set NOT NULL + server default
    op.alter_column(
        "llm_usage", "latency_ms",
        existing_type=sa.Integer(),
        nullable=False,
        server_default="0",
    )


def downgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "llm_usage"):
        return

    if _column_exists(conn, "llm_usage", "latency_ms"):
        op.alter_column(
            "llm_usage", "latency_ms",
            existing_type=sa.Integer(),
            nullable=True,
            server_default=None,
        )
