"""Add property system tables and backfill from phases.

Creates property_definitions, select_options, property_values, and
multi_select_values tables.  Then backfills existing phase data into
the property system (one PropertyDefinition per plan that has phases,
one SelectOption per phase, one PropertyValue per task that has a phase_id).

Does NOT drop the phases table or phase_id column — that happens in a
later migration after the read/write switch.

Revision ID: 0013
Revises: 0012
"""

import uuid
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID, JSONB, ENUM as PG_ENUM

# revision identifiers
revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


# ---------------------------------------------------------------------------
# Helpers – idempotency checks
# ---------------------------------------------------------------------------

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :name"
    ), {"name": enum_name})
    return result.scalar() is not None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()

    # 1. Create propertytype enum if not exists
    if not _enum_type_exists(conn, "propertytype"):
        conn.execute(text(
            "CREATE TYPE propertytype AS ENUM "
            "('select','multi_select','text','number','date','checkbox','url','person')"
        ))

    # Pre-create the PG_ENUM type object with create_type=False so
    # op.create_table will NOT attempt to re-create the enum.
    _propertytype = PG_ENUM(
        'select', 'multi_select', 'text', 'number', 'date', 'checkbox', 'url', 'person',
        name='propertytype',
        create_type=False,
    )

    # 2. Create property_definitions table
    if not _table_exists(conn, "property_definitions"):
        op.create_table(
            "property_definitions",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("plan_id", UUID(as_uuid=True), sa.ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("name", sa.String(150), nullable=False),
            sa.Column("slug", sa.String(80), nullable=False),
            sa.Column("property_type", _propertytype, nullable=False),
            sa.Column("icon", sa.String(50), nullable=True),
            sa.Column("color", sa.String(7), nullable=True),
            sa.Column("is_required", sa.Boolean, default=False),
            sa.Column("is_system", sa.Boolean, default=False),
            sa.Column("system_key", sa.String(30), nullable=True),
            sa.Column("order", sa.Integer, default=0),
            sa.Column("config", JSONB, server_default="{}"),
        )
        op.create_unique_constraint("uq_propdef_plan_slug", "property_definitions", ["plan_id", "slug"])
        op.create_index("ix_propdef_plan_order", "property_definitions", ["plan_id", "order"])
        op.create_index("ix_propdef_plan_system", "property_definitions", ["plan_id", "system_key"])

    # 3. Create select_options table
    if not _table_exists(conn, "select_options"):
        op.create_table(
            "select_options",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("property_id", UUID(as_uuid=True), sa.ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("value", sa.String(100), nullable=False),
            sa.Column("label", sa.String(150), nullable=False),
            sa.Column("color", sa.String(7), nullable=True),
            sa.Column("icon", sa.String(50), nullable=True),
            sa.Column("description", sa.Text, nullable=True),
            sa.Column("order", sa.Integer, default=0),
            sa.Column("is_default", sa.Boolean, default=False),
            sa.Column("meta", JSONB, server_default="{}"),
        )
        op.create_unique_constraint("uq_selopt_prop_value", "select_options", ["property_id", "value"])
        op.create_index("ix_selopt_prop_order", "select_options", ["property_id", "order"])

    # 4. Create property_values table
    if not _table_exists(conn, "property_values"):
        op.create_table(
            "property_values",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("task_id", UUID(as_uuid=True), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("property_id", UUID(as_uuid=True), sa.ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("value_text", sa.Text, nullable=True),
            sa.Column("value_number", sa.Numeric(12, 2), nullable=True),
            sa.Column("value_date", sa.Date, nullable=True),
            sa.Column("value_bool", sa.Boolean, nullable=True),
            sa.Column("value_option_id", UUID(as_uuid=True), sa.ForeignKey("select_options.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("value_user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True),
        )
        op.create_unique_constraint("uq_propval_task_prop", "property_values", ["task_id", "property_id"])
        op.create_index("ix_propval_prop_option", "property_values", ["property_id", "value_option_id"])
        op.create_index("ix_propval_prop_date", "property_values", ["property_id", "value_date"])
        op.create_index("ix_propval_prop_number", "property_values", ["property_id", "value_number"])

    # 5. Create multi_select_values table
    if not _table_exists(conn, "multi_select_values"):
        op.create_table(
            "multi_select_values",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, default=uuid.uuid4),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("task_id", UUID(as_uuid=True), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("property_id", UUID(as_uuid=True), sa.ForeignKey("property_definitions.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("option_id", UUID(as_uuid=True), sa.ForeignKey("select_options.id", ondelete="CASCADE"), nullable=False, index=True),
        )
        op.create_unique_constraint("uq_multisel_task_prop_opt", "multi_select_values", ["task_id", "property_id", "option_id"])
        op.create_index("ix_multisel_prop_option", "multi_select_values", ["property_id", "option_id"])
        op.create_index("ix_multisel_task_prop", "multi_select_values", ["task_id", "property_id"])

    # -----------------------------------------------------------------------
    # 6. Backfill: phases → property system
    # -----------------------------------------------------------------------
    # Skip backfill if property_definitions already has rows (re-run safety)
    existing = conn.execute(text(
        "SELECT 1 FROM property_definitions LIMIT 1"
    )).scalar()
    if existing is not None:
        return  # Already backfilled

    # Find all plans that have at least one phase
    plans_with_phases = conn.execute(text(
        "SELECT DISTINCT plan_id FROM phases"
    )).fetchall()

    for (plan_id,) in plans_with_phases:
        # Create a Phase PropertyDefinition for this plan
        prop_def_id = uuid.uuid4()
        conn.execute(text(
            "INSERT INTO property_definitions "
            "(id, created_at, updated_at, plan_id, name, slug, property_type, "
            " is_required, is_system, system_key, \"order\", config) "
            "VALUES (:id, NOW(), NOW(), :plan_id, 'Phase', 'phase', 'select', "
            " FALSE, TRUE, 'phase', 0, '{}')"
        ), {"id": prop_def_id, "plan_id": plan_id})

        # Create SelectOption per phase (preserve phase.id as option.id for easier mapping)
        phases = conn.execute(text(
            "SELECT id, name, slug, color, icon, description, \"order\" "
            "FROM phases WHERE plan_id = :plan_id ORDER BY \"order\""
        ), {"plan_id": plan_id}).fetchall()

        for phase in phases:
            phase_id, name, slug, color, icon, description, order = phase
            conn.execute(text(
                "INSERT INTO select_options "
                "(id, created_at, updated_at, property_id, value, label, color, icon, "
                " description, \"order\", is_default, meta) "
                "VALUES (:id, NOW(), NOW(), :prop_id, :value, :label, :color, :icon, "
                " :description, :ord, FALSE, '{}')"
            ), {
                "id": phase_id,  # Reuse phase UUID as option UUID
                "prop_id": prop_def_id,
                "value": slug,
                "label": name,
                "color": color,
                "icon": icon,
                "description": description,
                "ord": order,
            })

        # Create PropertyValue per task that references a phase
        tasks_with_phase = conn.execute(text(
            "SELECT id, phase_id FROM tasks "
            "WHERE plan_id = :plan_id AND phase_id IS NOT NULL"
        ), {"plan_id": plan_id}).fetchall()

        for task_id, phase_id in tasks_with_phase:
            pv_id = uuid.uuid4()
            conn.execute(text(
                "INSERT INTO property_values "
                "(id, created_at, updated_at, task_id, property_id, value_option_id) "
                "VALUES (:id, NOW(), NOW(), :task_id, :prop_id, :option_id)"
            ), {
                "id": pv_id,
                "task_id": task_id,
                "prop_id": prop_def_id,
                "option_id": phase_id,  # phase.id == select_option.id
            })


def downgrade() -> None:
    conn = op.get_bind()

    # Drop tables in reverse dependency order
    if _table_exists(conn, "multi_select_values"):
        op.drop_table("multi_select_values")
    if _table_exists(conn, "property_values"):
        op.drop_table("property_values")
    if _table_exists(conn, "select_options"):
        op.drop_table("select_options")
    if _table_exists(conn, "property_definitions"):
        op.drop_table("property_definitions")

    # Drop enum type
    if _enum_type_exists(conn, "propertytype"):
        op.execute(text("DROP TYPE propertytype"))
