"""Add trashed_at to tasks for soft-delete

Revision ID: 0018
Revises: 0017
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = '0018'
down_revision = '0017'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    columns = [c["name"] for c in inspect(conn).get_columns("tasks")]
    if "trashed_at" not in columns:
        op.add_column("tasks", sa.Column("trashed_at", sa.DateTime(timezone=True), nullable=True))
        op.create_index("ix_tasks_trashed_at", "tasks", ["trashed_at"])


def downgrade() -> None:
    conn = op.get_bind()
    columns = [c["name"] for c in inspect(conn).get_columns("tasks")]
    if "trashed_at" in columns:
        op.drop_index("ix_tasks_trashed_at", table_name="tasks")
        op.drop_column("tasks", "trashed_at")
