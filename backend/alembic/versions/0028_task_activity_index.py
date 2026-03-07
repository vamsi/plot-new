"""Add composite index for task activity timeline reads.

Revision ID: 0028
Revises: 0027
"""

from alembic import op
from sqlalchemy import text

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()
    index_name = "ix_task_activities_task_created_id"
    if not _index_exists(conn, index_name):
        op.create_index(
            index_name,
            "task_activities",
            ["task_id", "created_at", "id"],
            unique=False,
        )


def downgrade() -> None:
    conn = op.get_bind()
    index_name = "ix_task_activities_task_created_id"
    if _index_exists(conn, index_name):
        op.drop_index(index_name, table_name="task_activities")
