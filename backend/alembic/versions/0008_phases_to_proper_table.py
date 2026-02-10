"""Promote phases from JSONB to a proper table.

Revision ID: 0008_phases_table
Revises: 0007_plan_threads
Create Date: 2026-02-10

Creates a `phases` table with full columns, adds `phase_id` FK on `cards`,
drops the old `cards.phase` string column, `plans.phases` JSONB column,
and `plan_phases` table.

All steps are idempotent (safe to run on fresh DBs where create_all already applied).
"""
from alembic import op
from sqlalchemy import inspect, text
import sqlalchemy as sa

# revision identifiers
revision = '0008_phases_table'
down_revision = '0007_plan_threads'
branch_labels = None
depends_on = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()

    # 1. Create `phases` table (if not already created by create_all)
    if not _table_exists(conn, "phases"):
        op.create_table(
            "phases",
            sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=True), primary_key=True),
            sa.Column("created_at", sa.DateTime, nullable=False),
            sa.Column("updated_at", sa.DateTime, nullable=False),
            # Identity
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("slug", sa.String(80), nullable=False),
            # Core
            sa.Column("description", sa.Text, nullable=True),
            sa.Column("phase_type", sa.String(30), nullable=True),
            sa.Column("order", sa.Integer, default=0, nullable=False),
            # Visual
            sa.Column("color", sa.String(7), nullable=True),
            sa.Column("icon", sa.String(50), nullable=True),
            # Temporal
            sa.Column("start_date", sa.Date, nullable=True),
            sa.Column("end_date", sa.Date, nullable=True),
            sa.Column("duration_days", sa.Integer, nullable=True),
            sa.Column("weeks_label", sa.String(50), nullable=True),
            # Budget
            sa.Column("budget", sa.Numeric(12, 2), nullable=True),
            sa.Column("currency", sa.String(3), nullable=True),
            # Status / progress
            sa.Column("status", sa.String(20), default="active", nullable=False),
            sa.Column("progress_pct", sa.Float, nullable=True),
            # Location
            sa.Column("location", sa.String(255), nullable=True),
            sa.Column("location_lat", sa.Float, nullable=True),
            sa.Column("location_lng", sa.Float, nullable=True),
            # Routine
            sa.Column("recurrence", sa.String(50), nullable=True),
            sa.Column("time_of_day", sa.String(20), nullable=True),
            # Curriculum
            sa.Column("skill_level", sa.String(20), nullable=True),
            sa.Column("learning_outcomes", sa.dialects.postgresql.JSONB, nullable=True),
            # Metadata
            sa.Column("meta", sa.dialects.postgresql.JSONB, nullable=True),
            # Foreign keys
            sa.Column("plan_id", sa.dialects.postgresql.UUID(as_uuid=True), sa.ForeignKey("plans.id", ondelete="CASCADE"), nullable=False),
            sa.Column("created_by_id", sa.dialects.postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        )
        # Indexes and constraints
        op.create_unique_constraint("uq_phase_plan_slug", "phases", ["plan_id", "slug"])
        op.create_index("ix_phases_plan_order", "phases", ["plan_id", "order"])
        op.create_index("ix_phases_plan_id", "phases", ["plan_id"])
        op.create_index("ix_phases_created_by_id", "phases", ["created_by_id"])

    # 2. Add `phase_id` UUID column to `cards` (if not exists)
    if not _column_exists(conn, "cards", "phase_id"):
        op.add_column(
            "cards",
            sa.Column(
                "phase_id",
                sa.dialects.postgresql.UUID(as_uuid=True),
                nullable=True,
            ),
        )
        op.create_foreign_key(
            "fk_cards_phase_id",
            "cards",
            "phases",
            ["phase_id"],
            ["id"],
            ondelete="SET NULL",
        )
        if not _index_exists(conn, "ix_cards_phase_id"):
            op.create_index("ix_cards_phase_id", "cards", ["phase_id"])

    # 3. Add composite index for common query pattern (plan_id, phase_id, order)
    if not _index_exists(conn, "ix_cards_plan_phase_order"):
        op.create_index("ix_cards_plan_phase_order", "cards", ["plan_id", "phase_id", "order"])

    # 4. Drop old `cards.phase` string column (if exists)
    if _column_exists(conn, "cards", "phase"):
        op.drop_column("cards", "phase")

    # 5. Drop old `plans.phases` JSONB column (if exists)
    if _column_exists(conn, "plans", "phases"):
        op.drop_column("plans", "phases")

    # 6. Drop old `plan_phases` table (if exists)
    if _table_exists(conn, "plan_phases"):
        op.drop_table("plan_phases")


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()

    # Drop composite index
    if _index_exists(conn, "ix_cards_plan_phase_order"):
        op.drop_index("ix_cards_plan_phase_order", table_name="cards")

    # Re-add plans.phases JSONB column
    if not _column_exists(conn, "plans", "phases"):
        op.add_column("plans", sa.Column("phases", sa.dialects.postgresql.JSONB, nullable=True))

    # Re-add cards.phase string column
    if not _column_exists(conn, "cards", "phase"):
        op.add_column("cards", sa.Column("phase", sa.String(50), nullable=True))

    # Drop cards.phase_id
    if _column_exists(conn, "cards", "phase_id"):
        if _constraint_exists(conn, "cards", "fk_cards_phase_id"):
            op.drop_constraint("fk_cards_phase_id", "cards", type_="foreignkey")
        if _index_exists(conn, "ix_cards_phase_id"):
            op.drop_index("ix_cards_phase_id", table_name="cards")
        op.drop_column("cards", "phase_id")

    # Drop phases table
    if _table_exists(conn, "phases"):
        op.drop_table("phases")
