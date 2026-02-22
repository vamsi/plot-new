"""Promote due_date and assigned_to to system properties.

Data migration only — no schema changes.
Creates system PropertyDefinitions for due_date (DATE) and assigned_to (PERSON)
for each existing plot, then backfills PropertyValues from task columns.
"""
from alembic import op
from sqlalchemy import text

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()

    # Get all plot IDs
    plots = conn.execute(text("SELECT id FROM plots")).fetchall()

    for (plot_id,) in plots:
        # --- due_date ---
        existing = conn.execute(text(
            "SELECT id FROM property_definitions "
            "WHERE plot_id = :pid AND system_key = 'due_date'"
        ), {"pid": plot_id}).scalar_one_or_none()

        if not existing:
            conn.execute(text(
                "INSERT INTO property_definitions "
                "(id, plot_id, name, slug, property_type, is_system, system_key, \"order\", config, is_required, created_at, updated_at) "
                "VALUES (gen_random_uuid(), :pid, 'Due Date', 'due-date', 'DATE', true, 'due_date', 3, '{}', false, now(), now()) "
                "RETURNING id"
            ), {"pid": plot_id})
            dd_id = conn.execute(text(
                "SELECT id FROM property_definitions "
                "WHERE plot_id = :pid AND system_key = 'due_date'"
            ), {"pid": plot_id}).scalar_one()
        else:
            dd_id = existing

        # Backfill PropertyValues for tasks with due_date set
        conn.execute(text(
            "INSERT INTO property_values (id, task_id, property_id, value_date, created_at, updated_at) "
            "SELECT gen_random_uuid(), t.id, :prop_id, t.due_date, now(), now() "
            "FROM tasks t "
            "WHERE t.plot_id = :pid AND t.due_date IS NOT NULL "
            "AND NOT EXISTS ("
            "  SELECT 1 FROM property_values pv "
            "  WHERE pv.task_id = t.id AND pv.property_id = :prop_id"
            ")"
        ), {"pid": plot_id, "prop_id": dd_id})

        # --- assigned_to ---
        existing = conn.execute(text(
            "SELECT id FROM property_definitions "
            "WHERE plot_id = :pid AND system_key = 'assigned_to'"
        ), {"pid": plot_id}).scalar_one_or_none()

        if not existing:
            conn.execute(text(
                "INSERT INTO property_definitions "
                "(id, plot_id, name, slug, property_type, is_system, system_key, \"order\", config, is_required, created_at, updated_at) "
                "VALUES (gen_random_uuid(), :pid, 'Assignee', 'assigned-to', 'PERSON', true, 'assigned_to', 4, '{}', false, now(), now()) "
                "RETURNING id"
            ), {"pid": plot_id})
            at_id = conn.execute(text(
                "SELECT id FROM property_definitions "
                "WHERE plot_id = :pid AND system_key = 'assigned_to'"
            ), {"pid": plot_id}).scalar_one()
        else:
            at_id = existing

        # Backfill PropertyValues for tasks with assigned_to_id set
        conn.execute(text(
            "INSERT INTO property_values (id, task_id, property_id, value_user_id, created_at, updated_at) "
            "SELECT gen_random_uuid(), t.id, :prop_id, t.assigned_to_id, now(), now() "
            "FROM tasks t "
            "WHERE t.plot_id = :pid AND t.assigned_to_id IS NOT NULL "
            "AND NOT EXISTS ("
            "  SELECT 1 FROM property_values pv "
            "  WHERE pv.task_id = t.id AND pv.property_id = :prop_id"
            ")"
        ), {"pid": plot_id, "prop_id": at_id})


def downgrade() -> None:
    # Data-only migration — PropertyValues/PropertyDefinitions remain but are harmless
    pass
