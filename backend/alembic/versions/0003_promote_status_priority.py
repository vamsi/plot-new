"""Promote status and priority to system properties."""
from alembic import op
from sqlalchemy import text

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :name"
    ), {"name": enum_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # Step 1: Convert enum columns to varchar
    # Using text cast which works for both enum→varchar and varchar→varchar (no-op)
    conn.execute(text(
        "ALTER TABLE tasks ALTER COLUMN status TYPE VARCHAR(30) USING status::text"
    ))
    conn.execute(text(
        "ALTER TABLE tasks ALTER COLUMN status SET DEFAULT 'todo'"
    ))
    conn.execute(text(
        "ALTER TABLE tasks ALTER COLUMN priority TYPE VARCHAR(20) USING priority::text"
    ))
    conn.execute(text(
        "ALTER TABLE tasks ALTER COLUMN priority SET DEFAULT 'medium'"
    ))

    # Step 2: Drop old enum types (now safe — no columns depend on them)
    if _enum_type_exists(conn, "taskstatus"):
        conn.execute(text("DROP TYPE taskstatus"))
    if _enum_type_exists(conn, "taskpriority"):
        conn.execute(text("DROP TYPE taskpriority"))

    # Step 3: Create system PropertyDefinitions + PropertyValues for existing plots
    # This is a data migration -- for each plot that doesn't already have
    # status/priority system properties, create them and backfill PropertyValues.

    # Get plots that don't have status system property yet
    result = conn.execute(text("""
        SELECT p.id FROM plots p
        WHERE NOT EXISTS (
            SELECT 1 FROM property_definitions pd
            WHERE pd.plot_id = p.id AND pd.system_key = 'status'
        )
    """))
    plot_ids = [row[0] for row in result]

    for plot_id in plot_ids:
        # Create status PropertyDefinition
        conn.execute(text("""
            INSERT INTO property_definitions (id, plot_id, name, slug, property_type, is_system, system_key, "order", created_at, updated_at)
            VALUES (gen_random_uuid(), :plot_id, 'Status', 'status', 'SELECT', true, 'status', 1, now(), now())
        """), {"plot_id": plot_id})

        # Get the status property definition ID
        result = conn.execute(text("""
            SELECT id FROM property_definitions
            WHERE plot_id = :plot_id AND system_key = 'status'
        """), {"plot_id": plot_id})
        status_pd_id = result.scalar_one()

        # Create default status options
        status_options = [
            ("todo", "Backlog", "#94a3b8", 0),
            ("in_progress", "In Progress", "#3b82f6", 1),
            ("done", "Done", "#22c55e", 2),
            ("blocked", "Blocked", "#ef4444", 3),
            ("cancelled", "Cancelled", "#6b7280", 4),
        ]
        option_value_to_id = {}
        for value, label, color, order in status_options:
            conn.execute(text("""
                INSERT INTO select_options (id, property_id, value, label, color, "order", created_at, updated_at)
                VALUES (gen_random_uuid(), :prop_id, :value, :label, :color, :order, now(), now())
            """), {"prop_id": status_pd_id, "value": value, "label": label, "color": color, "order": order})
            result = conn.execute(text("""
                SELECT id FROM select_options
                WHERE property_id = :prop_id AND value = :value
            """), {"prop_id": status_pd_id, "value": value})
            option_value_to_id[value] = result.scalar_one()

        # Backfill PropertyValues for tasks with status
        result = conn.execute(text("""
            SELECT id, status FROM tasks WHERE plot_id = :plot_id AND trashed_at IS NULL
        """), {"plot_id": plot_id})
        for task_id, status_val in result:
            option_id = option_value_to_id.get(status_val)
            if option_id:
                conn.execute(text("""
                    INSERT INTO property_values (id, task_id, property_id, value_option_id, created_at, updated_at)
                    VALUES (gen_random_uuid(), :task_id, :prop_id, :option_id, now(), now())
                """), {"task_id": task_id, "prop_id": status_pd_id, "option_id": option_id})

    # Same for priority
    result = conn.execute(text("""
        SELECT p.id FROM plots p
        WHERE NOT EXISTS (
            SELECT 1 FROM property_definitions pd
            WHERE pd.plot_id = p.id AND pd.system_key = 'priority'
        )
    """))
    plot_ids = [row[0] for row in result]

    for plot_id in plot_ids:
        conn.execute(text("""
            INSERT INTO property_definitions (id, plot_id, name, slug, property_type, is_system, system_key, "order", created_at, updated_at)
            VALUES (gen_random_uuid(), :plot_id, 'Priority', 'priority', 'SELECT', true, 'priority', 2, now(), now())
        """), {"plot_id": plot_id})

        result = conn.execute(text("""
            SELECT id FROM property_definitions
            WHERE plot_id = :plot_id AND system_key = 'priority'
        """), {"plot_id": plot_id})
        priority_pd_id = result.scalar_one()

        priority_options = [
            ("critical", "Critical", "#dc2626", 0),
            ("high", "High", "#f97316", 1),
            ("medium", "Medium", "#eab308", 2),
            ("low", "Low", "#22c55e", 3),
        ]
        option_value_to_id = {}
        for value, label, color, order in priority_options:
            conn.execute(text("""
                INSERT INTO select_options (id, property_id, value, label, color, "order", created_at, updated_at)
                VALUES (gen_random_uuid(), :prop_id, :value, :label, :color, :order, now(), now())
            """), {"prop_id": priority_pd_id, "value": value, "label": label, "color": color, "order": order})
            result = conn.execute(text("""
                SELECT id FROM select_options
                WHERE property_id = :prop_id AND value = :value
            """), {"prop_id": priority_pd_id, "value": value})
            option_value_to_id[value] = result.scalar_one()

        result = conn.execute(text("""
            SELECT id, priority FROM tasks WHERE plot_id = :plot_id AND trashed_at IS NULL
        """), {"plot_id": plot_id})
        for task_id, priority_val in result:
            option_id = option_value_to_id.get(priority_val)
            if option_id:
                conn.execute(text("""
                    INSERT INTO property_values (id, task_id, property_id, value_option_id, created_at, updated_at)
                    VALUES (gen_random_uuid(), :task_id, :prop_id, :option_id, now(), now())
                """), {"task_id": task_id, "prop_id": priority_pd_id, "option_id": option_id})


def downgrade() -> None:
    pass
