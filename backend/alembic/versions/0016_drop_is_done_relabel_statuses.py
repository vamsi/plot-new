"""Drop is_done column from tasks, relabel status options.

Revision ID: 0016
Revises: 0015
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text

# revision identifiers
revision = "0016"
down_revision = "0015"


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Sync: ensure any is_done=TRUE tasks have status='done'
    if _column_exists(conn, "tasks", "is_done"):
        conn.execute(text(
            "UPDATE tasks SET status = 'done' WHERE is_done = TRUE AND status != 'done'"
        ))
        # 2. Drop the is_done column
        op.drop_column("tasks", "is_done")

    # 3. Relabel status SelectOption labels
    label_updates = [
        ("Backlog", "To Do"),
        ("In Progress", "Doing"),
    ]
    for old_label, new_label in label_updates:
        conn.execute(text(
            "UPDATE select_options SET label = :new_label "
            "WHERE label = :old_label "
            "AND property_id IN ("
            "  SELECT id FROM property_definitions "
            "  WHERE is_system = TRUE AND system_key = 'status'"
            ")"
        ), {"old_label": old_label, "new_label": new_label})


def downgrade() -> None:
    conn = op.get_bind()

    # Re-add is_done column
    if not _column_exists(conn, "tasks", "is_done"):
        op.add_column("tasks", sa.Column("is_done", sa.Boolean(), nullable=False, server_default="false"))
        op.create_index("ix_tasks_is_done", "tasks", ["is_done"])
        # Sync from status
        conn.execute(text(
            "UPDATE tasks SET is_done = TRUE WHERE status = 'done'"
        ))

    # Revert labels
    label_reverts = [
        ("To Do", "Backlog"),
        ("Doing", "In Progress"),
    ]
    for old_label, new_label in label_reverts:
        conn.execute(text(
            "UPDATE select_options SET label = :new_label "
            "WHERE label = :old_label "
            "AND property_id IN ("
            "  SELECT id FROM property_definitions "
            "  WHERE is_system = TRUE AND system_key = 'status'"
            ")"
        ), {"old_label": old_label, "new_label": new_label})
