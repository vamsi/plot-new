"""Add suggestion tracking columns to artifacts.

Revision ID: 0023
Revises: 0022
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "artifacts", "from_suggestion"):
        op.add_column(
            "artifacts",
            sa.Column("from_suggestion", sa.Boolean(), server_default="false", nullable=False),
        )

    if not _column_exists(conn, "artifacts", "suggestion_title"):
        op.add_column(
            "artifacts",
            sa.Column("suggestion_title", sa.String(255), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "artifacts", "suggestion_title"):
        op.drop_column("artifacts", "suggestion_title")

    if _column_exists(conn, "artifacts", "from_suggestion"):
        op.drop_column("artifacts", "from_suggestion")
