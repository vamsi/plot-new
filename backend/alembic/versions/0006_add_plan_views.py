"""Add views JSONB column to plans table.

Stores view configurations (board, list, calendar, etc.) per plan.

Revision ID: 0006
Revises: 0005
Create Date: 2026-02-15 00:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect
from sqlalchemy.dialects.postgresql import JSONB

# revision identifiers
revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plans", "views"):
        op.add_column("plans", sa.Column("views", JSONB, nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plans", "views"):
        op.drop_column("plans", "views")
