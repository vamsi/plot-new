"""Add icon column to plans for emoji icons.

Revision ID: 0011
Revises: 0010
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plans", "icon"):
        op.add_column(
            "plans",
            sa.Column("icon", sa.String(10), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plans", "icon"):
        op.drop_column("plans", "icon")
