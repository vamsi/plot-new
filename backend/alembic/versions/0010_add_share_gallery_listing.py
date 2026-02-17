"""Add is_listed column to plan_shares for explore gallery.

Revision ID: 0010
Revises: 0009
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plan_shares", "is_listed"):
        op.add_column(
            "plan_shares",
            sa.Column("is_listed", sa.Boolean(), nullable=False, server_default="false"),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plan_shares", "is_listed"):
        op.drop_column("plan_shares", "is_listed")
