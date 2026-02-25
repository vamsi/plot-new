"""Add start_date column to tasks table.

Revision ID: 0012
Revises: 0011
"""
from alembic import op
from sqlalchemy import inspect
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "tasks"):
        return

    if not _column_exists(conn, "tasks", "start_date"):
        op.add_column("tasks", sa.Column("start_date", sa.Date(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "tasks"):
        return

    if _column_exists(conn, "tasks", "start_date"):
        op.drop_column("tasks", "start_date")
