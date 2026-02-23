"""Add name column to integration_instances and drop unique constraint.

Revision ID: 0008
Revises: 0007
Create Date: 2026-02-24
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # Add name column if not exists
    if _table_exists(conn, "integration_instances") and not _column_exists(conn, "integration_instances", "name"):
        op.add_column("integration_instances", sa.Column("name", sa.String(150), nullable=True))

    # Drop unique constraint allowing multiple webhooks per user
    if _constraint_exists(conn, "integration_instances", "uq_instance_user_provider_plot"):
        op.drop_constraint("uq_instance_user_provider_plot", "integration_instances", type_="unique")


def downgrade() -> None:
    conn = op.get_bind()

    if _table_exists(conn, "integration_instances"):
        if _column_exists(conn, "integration_instances", "name"):
            op.drop_column("integration_instances", "name")

        if not _constraint_exists(conn, "integration_instances", "uq_instance_user_provider_plot"):
            op.create_unique_constraint(
                "uq_instance_user_provider_plot",
                "integration_instances",
                ["user_id", "provider_id", "plot_id"],
            )
