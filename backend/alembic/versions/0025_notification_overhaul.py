"""Notification overhaul — add is_archived, actor_id, composite index.

Revision ID: 0025
Revises: 0024
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # Add is_archived column
    if not _column_exists(conn, "notifications", "is_archived"):
        op.add_column("notifications", sa.Column(
            "is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false"),
        ))

    # Add actor_id column with FK
    if not _column_exists(conn, "notifications", "actor_id"):
        op.add_column("notifications", sa.Column(
            "actor_id",
            sa.UUID(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ))

    # Add composite index for efficient filtered queries
    if not _index_exists(conn, "ix_notifications_user_archived"):
        op.create_index(
            "ix_notifications_user_archived",
            "notifications",
            ["user_id", "is_archived", "is_read", "created_at"],
        )

    # Add index on actor_id for FK lookups
    if not _index_exists(conn, "ix_notifications_actor_id"):
        op.create_index(
            "ix_notifications_actor_id",
            "notifications",
            ["actor_id"],
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _index_exists(conn, "ix_notifications_user_archived"):
        op.drop_index("ix_notifications_user_archived", table_name="notifications")
    if _index_exists(conn, "ix_notifications_actor_id"):
        op.drop_index("ix_notifications_actor_id", table_name="notifications")
    if _column_exists(conn, "notifications", "actor_id"):
        op.drop_column("notifications", "actor_id")
    if _column_exists(conn, "notifications", "is_archived"):
        op.drop_column("notifications", "is_archived")
