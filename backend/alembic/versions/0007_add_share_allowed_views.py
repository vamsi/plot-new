"""Add allowed_views JSONB column to plan_shares table.

Stores which views (board, list, calendar, timeline, grid) are available
on a public share link.

Revision ID: 0007
Revises: 0006
Create Date: 2026-02-15 00:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect
from sqlalchemy.dialects.postgresql import JSONB

# revision identifiers, used by Alembic.
revision: str = "0007"
down_revision: Union[str, None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plan_shares", "allowed_views"):
        op.add_column(
            "plan_shares",
            sa.Column("allowed_views", JSONB, nullable=False, server_default='[]'),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plan_shares", "allowed_views"):
        op.drop_column("plan_shares", "allowed_views")
