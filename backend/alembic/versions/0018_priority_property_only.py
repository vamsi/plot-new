"""Priority property-only: backfill PropertyValues, rename critical→urgent, drop column.

Revision ID: 0018
Revises: 0017
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


# revision identifiers
revision = "0018"
down_revision = "0017"


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Backfill: create PropertyValue rows for tasks that have a priority
    #    column value but no PropertyValue for the priority system property.
    conn.execute(text("""
        INSERT INTO property_values (id, task_id, property_id, value_option_id, created_at, updated_at)
        SELECT
            gen_random_uuid(),
            t.id,
            pd.id,
            so.id,
            NOW(),
            NOW()
        FROM tasks t
        JOIN plots p ON t.plot_id = p.id
        JOIN property_definitions pd ON pd.plot_id = p.id
            AND pd.is_system = true
            AND pd.system_key = 'priority'
        JOIN select_options so ON so.property_id = pd.id
            AND so.value = t.priority
        WHERE t.priority IS NOT NULL
          AND t.priority != ''
          AND NOT EXISTS (
              SELECT 1 FROM property_values pv
              WHERE pv.task_id = t.id AND pv.property_id = pd.id
          )
    """))

    # 2. Rename critical → urgent in select_options for priority properties
    conn.execute(text("""
        UPDATE select_options so
        SET value = 'urgent', label = 'Urgent'
        FROM property_definitions pd
        WHERE so.property_id = pd.id
          AND pd.is_system = true
          AND pd.system_key = 'priority'
          AND so.value = 'critical'
    """))

    # 3. Also update any PropertyValue references that pointed to critical
    #    (already handled by step 2 since PVs reference option IDs, not strings)

    # 4. Drop the priority column from tasks
    if _column_exists(conn, "tasks", "priority"):
        op.drop_column("tasks", "priority")


def downgrade() -> None:
    conn = op.get_bind()

    # Re-add the priority column
    if not _column_exists(conn, "tasks", "priority"):
        op.add_column("tasks", sa.Column("priority", sa.String(20), server_default="medium", nullable=False))

    # Backfill from PropertyValues
    conn.execute(text("""
        UPDATE tasks t
        SET priority = so.value
        FROM property_values pv
        JOIN property_definitions pd ON pv.property_id = pd.id
        JOIN select_options so ON pv.value_option_id = so.id
        WHERE pv.task_id = t.id
          AND pd.is_system = true
          AND pd.system_key = 'priority'
    """))

    # Rename urgent back to critical
    conn.execute(text("""
        UPDATE select_options so
        SET value = 'critical', label = 'Critical'
        FROM property_definitions pd
        WHERE so.property_id = pd.id
          AND pd.is_system = true
          AND pd.system_key = 'priority'
          AND so.value = 'urgent'
    """))

    # Fix any tasks that got 'urgent' as their priority
    conn.execute(text("""
        UPDATE tasks SET priority = 'critical' WHERE priority = 'urgent'
    """))
