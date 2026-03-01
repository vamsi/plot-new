"""Add review status, remove blocked status.

Revision ID: 0017
Revises: 0016
"""
from alembic import op
from sqlalchemy import text


# revision identifiers
revision = "0017"
down_revision = "0016"


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Migrate blocked tasks → todo
    conn.execute(text(
        "UPDATE tasks SET status = 'todo' WHERE status = 'blocked'"
    ))

    # 2. Remove "blocked"/"Waiting" SelectOption from all status properties
    conn.execute(text(
        "DELETE FROM select_options "
        "WHERE value = 'blocked' "
        "AND property_id IN ("
        "  SELECT id FROM property_definitions "
        "  WHERE is_system = TRUE AND system_key = 'status'"
        ")"
    ))

    # 3. Add "review" SelectOption to every status property (if not already present)
    conn.execute(text(
        "INSERT INTO select_options (id, property_id, value, label, color, \"order\", is_default, meta, created_at, updated_at) "
        "SELECT gen_random_uuid(), pd.id, 'review', 'Review', '#8b5cf6', 2, false, '{}', now(), now() "
        "FROM property_definitions pd "
        "WHERE pd.is_system = TRUE AND pd.system_key = 'status' "
        "AND NOT EXISTS ("
        "  SELECT 1 FROM select_options so "
        "  WHERE so.property_id = pd.id AND so.value = 'review'"
        ")"
    ))

    # 4. Re-order existing options: todo=0, in_progress=1, review=2, done=3, cancelled=4
    order_map = [
        ("todo", 0),
        ("in_progress", 1),
        ("review", 2),
        ("done", 3),
        ("cancelled", 4),
    ]
    for value, order in order_map:
        conn.execute(text(
            "UPDATE select_options SET \"order\" = :ord "
            "WHERE value = :val "
            "AND property_id IN ("
            "  SELECT id FROM property_definitions "
            "  WHERE is_system = TRUE AND system_key = 'status'"
            ")"
        ), {"val": value, "ord": order})


def downgrade() -> None:
    conn = op.get_bind()

    # Migrate review tasks back to in_progress before removing the option
    conn.execute(text(
        "UPDATE tasks SET status = 'in_progress' WHERE status = 'review'"
    ))

    # Remove review option
    conn.execute(text(
        "DELETE FROM select_options "
        "WHERE value = 'review' "
        "AND property_id IN ("
        "  SELECT id FROM property_definitions "
        "  WHERE is_system = TRUE AND system_key = 'status'"
        ")"
    ))

    # Re-add blocked/Waiting option
    conn.execute(text(
        "INSERT INTO select_options (id, property_id, value, label, color, \"order\", is_default, meta, created_at, updated_at) "
        "SELECT gen_random_uuid(), pd.id, 'blocked', 'Waiting', '#ef4444', 3, false, '{}', now(), now() "
        "FROM property_definitions pd "
        "WHERE pd.is_system = TRUE AND pd.system_key = 'status' "
        "AND NOT EXISTS ("
        "  SELECT 1 FROM select_options so "
        "  WHERE so.property_id = pd.id AND so.value = 'blocked'"
        ")"
    ))

    # Re-order: todo=0, in_progress=1, done=2, blocked=3, cancelled=4
    order_map = [
        ("todo", 0),
        ("in_progress", 1),
        ("done", 2),
        ("blocked", 3),
        ("cancelled", 4),
    ]
    for value, order in order_map:
        conn.execute(text(
            "UPDATE select_options SET \"order\" = :ord "
            "WHERE value = :val "
            "AND property_id IN ("
            "  SELECT id FROM property_definitions "
            "  WHERE is_system = TRUE AND system_key = 'status'"
            ")"
        ), {"val": value, "ord": order})
