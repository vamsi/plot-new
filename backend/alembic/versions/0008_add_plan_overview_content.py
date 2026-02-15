"""Add overview_content Text column to plans table.

Stores the HTML content of the plan overview document page.

Revision ID: 0008
Revises: 0007
Create Date: 2026-02-15 00:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

# revision identifiers, used by Alembic.
revision: str = "0008"
down_revision: Union[str, None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "plans", "overview_content"):
        op.add_column(
            "plans",
            sa.Column("overview_content", sa.Text, nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "plans", "overview_content"):
        op.drop_column("plans", "overview_content")
