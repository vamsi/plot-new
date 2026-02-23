"""Add executive_summary to plots.

Revision ID: 0006
Revises: 0005
Create Date: 2026-02-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plots", "executive_summary"):
        op.add_column("plots", sa.Column("executive_summary", sa.Text(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plots", "executive_summary"):
        op.drop_column("plots", "executive_summary")
