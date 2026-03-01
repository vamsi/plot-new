"""Drop phases table, add primary_property_id to plots, remove phase_id from tasks.

Pre-launch migration — no production data migration needed.

Revision ID: 0015
Revises: 0014
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID

# revision identifiers
revision = "0015"
down_revision = "0014"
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


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Add primary_property_id to plots
    if not _column_exists(conn, "plots", "primary_property_id"):
        op.add_column(
            "plots",
            sa.Column("primary_property_id", UUID(as_uuid=True), nullable=True),
        )
        op.create_foreign_key(
            "fk_plots_primary_property_id",
            "plots",
            "property_definitions",
            ["primary_property_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # 2. Drop phase_id from tasks
    if _column_exists(conn, "tasks", "phase_id"):
        # Drop composite index first
        if _index_exists(conn, "ix_tasks_plot_phase_order"):
            op.drop_index("ix_tasks_plot_phase_order", table_name="tasks")
        # Drop FK constraint
        if _constraint_exists(conn, "tasks", "tasks_phase_id_fkey"):
            op.drop_constraint("tasks_phase_id_fkey", "tasks", type_="foreignkey")
        op.drop_column("tasks", "phase_id")

    # 3. Drop phases table
    if _table_exists(conn, "phases"):
        op.drop_table("phases")

    # 4. Remove "phase" system property definitions (clean slate)
    conn.execute(text(
        "DELETE FROM property_values WHERE property_id IN "
        "(SELECT id FROM property_definitions WHERE system_key = 'phase')"
    ))
    conn.execute(text(
        "DELETE FROM select_options WHERE property_id IN "
        "(SELECT id FROM property_definitions WHERE system_key = 'phase')"
    ))
    conn.execute(text(
        "DELETE FROM property_definitions WHERE system_key = 'phase'"
    ))


def downgrade() -> None:
    """No downgrade — this is a pre-launch destructive migration."""
    pass
