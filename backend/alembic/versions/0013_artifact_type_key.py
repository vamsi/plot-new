"""Add canonical artifact_type_key column.

Revision ID: 0013
Revises: 0012
"""

from alembic import op
from sqlalchemy import inspect
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "artifacts"):
        return

    if not _column_exists(conn, "artifacts", "artifact_type_key"):
        op.add_column("artifacts", sa.Column("artifact_type_key", sa.String(length=100), nullable=True))

    op.execute(
        sa.text(
            "UPDATE artifacts "
            "SET artifact_type_key = CAST(artifact_type AS TEXT) "
            "WHERE artifact_type_key IS NULL"
        )
    )


def downgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "artifacts"):
        return

    if _column_exists(conn, "artifacts", "artifact_type_key"):
        op.drop_column("artifacts", "artifact_type_key")
