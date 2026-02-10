"""Add plan-level threads support.

Revision ID: 0007_plan_threads
Revises: 0006_rename_attachments
Create Date: 2026-02-10

Makes card_id nullable on threads, adds plan_id FK, adds CHECK constraint
ensuring exactly one of card_id or plan_id is set.

Note: Because the initial migration (0001) uses Base.metadata.create_all() with
current model definitions, databases created after this code change already have
the new schema. This migration is idempotent.
"""
from alembic import op
from sqlalchemy import inspect, text
import sqlalchemy as sa

# revision identifiers
revision = '0007_plan_threads'
down_revision = '0006_rename_attachments'
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _column_is_nullable(conn, table: str, column: str) -> bool:
    for c in inspect(conn).get_columns(table):
        if c["name"] == column:
            return c["nullable"]
    return False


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

    # 1. Make card_id nullable (if it's currently NOT NULL)
    if not _column_is_nullable(conn, "threads", "card_id"):
        op.alter_column("threads", "card_id", nullable=True)

    # 2. Add plan_id column (if not exists)
    if not _column_exists(conn, "threads", "plan_id"):
        op.add_column(
            "threads",
            sa.Column("plan_id", sa.dialects.postgresql.UUID(as_uuid=True), nullable=True),
        )
        op.create_foreign_key(
            "fk_threads_plan_id",
            "threads",
            "plans",
            ["plan_id"],
            ["id"],
            ondelete="CASCADE",
        )

    # 3. Add index on plan_id (if not exists)
    if not _index_exists(conn, "ix_threads_plan_id"):
        op.create_index("ix_threads_plan_id", "threads", ["plan_id"])

    # 4. Add CHECK constraint: exactly one of card_id or plan_id must be set
    if not _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.create_check_constraint(
            "chk_thread_scope",
            "threads",
            "(card_id IS NOT NULL AND plan_id IS NULL) OR (card_id IS NULL AND plan_id IS NOT NULL)",
        )


def downgrade() -> None:
    conn = op.get_bind()

    # Remove CHECK constraint
    if _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.drop_constraint("chk_thread_scope", "threads", type_="check")

    # Remove index
    if _index_exists(conn, "ix_threads_plan_id"):
        op.drop_index("ix_threads_plan_id", table_name="threads")

    # Remove plan_id column
    if _column_exists(conn, "threads", "plan_id"):
        op.drop_column("threads", "plan_id")

    # Make card_id NOT NULL again
    if _column_is_nullable(conn, "threads", "card_id"):
        op.alter_column("threads", "card_id", nullable=False)
