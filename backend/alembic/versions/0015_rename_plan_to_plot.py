"""Rename plan entity to plot throughout the database.

Renames tables, columns, indexes, foreign keys, and constraints.
All operations are idempotent (safe to run on both old and new schemas).

PostgreSQL ALTER TABLE RENAME and ALTER COLUMN RENAME are metadata-only
operations (instant, no table rewrite).

Revision ID: 0015
Revises: 0014
"""

from alembic import op
from sqlalchemy import inspect, text


# revision identifiers
revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


# =============================================================================
# HELPERS
# =============================================================================

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    if not _table_exists(conn, table):
        return False
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": name})
    return result.scalar() is not None


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def _fk_exists(conn, constraint_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE constraint_type = 'FOREIGN KEY' AND constraint_name = :name"
    ), {"name": constraint_name})
    return result.scalar() is not None


def _rename_table(conn, old: str, new: str):
    if _table_exists(conn, old) and not _table_exists(conn, new):
        op.rename_table(old, new)


def _rename_column(conn, table: str, old: str, new: str):
    if _table_exists(conn, table) and _column_exists(conn, table, old) and not _column_exists(conn, table, new):
        op.alter_column(table, old, new_column_name=new)


def _rename_index(conn, old: str, new: str):
    if _index_exists(conn, old) and not _index_exists(conn, new):
        conn.execute(text(f'ALTER INDEX IF EXISTS "{old}" RENAME TO "{new}"'))


def _rename_constraint(conn, table: str, old: str, new: str):
    if _constraint_exists(conn, table, old) and not _constraint_exists(conn, table, new):
        conn.execute(text(
            f'ALTER TABLE "{table}" RENAME CONSTRAINT "{old}" TO "{new}"'
        ))


# =============================================================================
# UPGRADE
# =============================================================================

def upgrade() -> None:
    conn = op.get_bind()

    # -------------------------------------------------------------------------
    # 1. TABLE RENAMES
    # -------------------------------------------------------------------------
    _rename_table(conn, "plans", "plots")
    _rename_table(conn, "plan_collaborators", "plot_collaborators")
    _rename_table(conn, "plan_shares", "plot_shares")

    # -------------------------------------------------------------------------
    # 2. COLUMN RENAMES (plan_id → plot_id)
    # -------------------------------------------------------------------------

    # plot_collaborators.plan_id → plot_id
    _rename_column(conn, "plot_collaborators", "plan_id", "plot_id")
    # plot_shares.plan_id → plot_id
    _rename_column(conn, "plot_shares", "plan_id", "plot_id")
    # tasks.plan_id → plot_id
    _rename_column(conn, "tasks", "plan_id", "plot_id")
    # phases.plan_id → plot_id
    _rename_column(conn, "phases", "plan_id", "plot_id")
    # threads.plan_id → plot_id
    _rename_column(conn, "threads", "plan_id", "plot_id")
    # property_definitions.plan_id → plot_id
    _rename_column(conn, "property_definitions", "plan_id", "plot_id")
    # domain_events.plan_id → plot_id
    _rename_column(conn, "domain_events", "plan_id", "plot_id")
    # integration_instances.plan_id → plot_id
    _rename_column(conn, "integration_instances", "plan_id", "plot_id")
    # plots.plan_score → plot_score
    _rename_column(conn, "plots", "plan_score", "plot_score")

    # -------------------------------------------------------------------------
    # 3. INDEX RENAMES
    # -------------------------------------------------------------------------

    # plots table indexes
    _rename_index(conn, "ix_plans_workspace_lifecycle", "ix_plots_workspace_lifecycle")
    _rename_index(conn, "ix_plans_workspace_favorite", "ix_plots_workspace_favorite")

    # plot_collaborators indexes
    _rename_index(conn, "uq_plan_collaborator_user", "uq_plot_collaborator_user")
    _rename_index(conn, "uq_plan_collaborator_email", "uq_plot_collaborator_email")
    _rename_index(conn, "ix_plan_collaborators_plan_id", "ix_plot_collaborators_plot_id")
    _rename_index(conn, "ix_plan_collaborators_user_id", "ix_plot_collaborators_user_id")
    _rename_index(conn, "ix_plan_collaborators_email", "ix_plot_collaborators_email")

    # tasks indexes
    _rename_index(conn, "ix_tasks_plan_phase_order", "ix_tasks_plot_phase_order")

    # phases indexes
    _rename_index(conn, "ix_phases_plan_order", "ix_phases_plot_order")

    # property_definitions indexes
    _rename_index(conn, "ix_propdef_plan_order", "ix_propdef_plot_order")
    _rename_index(conn, "ix_propdef_plan_system", "ix_propdef_plot_system")

    # domain_events indexes
    _rename_index(conn, "ix_domain_events_plan_type", "ix_domain_events_plot_type")

    # integration_instances indexes
    _rename_index(conn, "ix_instance_plan_active", "ix_instance_plot_active")

    # -------------------------------------------------------------------------
    # 4. UNIQUE CONSTRAINT RENAMES
    # -------------------------------------------------------------------------

    _rename_constraint(conn, "plots", "uq_plan_workspace_slug", "uq_plot_workspace_slug")
    _rename_constraint(conn, "phases", "uq_phase_plan_slug", "uq_phase_plot_slug")
    _rename_constraint(conn, "property_definitions", "uq_propdef_plan_slug", "uq_propdef_plot_slug")
    _rename_constraint(conn, "integration_instances", "uq_instance_user_provider_plan", "uq_instance_user_provider_plot")

    # -------------------------------------------------------------------------
    # 5. CHECK CONSTRAINT on threads (plan_id → plot_id in expression)
    # -------------------------------------------------------------------------
    # Drop old CHECK and recreate with new column names
    if _constraint_exists(conn, "threads", "chk_thread_scope"):
        conn.execute(text('ALTER TABLE threads DROP CONSTRAINT "chk_thread_scope"'))
    # Recreate with updated column name
    conn.execute(text(
        'ALTER TABLE threads ADD CONSTRAINT "chk_thread_scope" '
        'CHECK ((task_id IS NOT NULL AND plot_id IS NULL) OR '
        '(task_id IS NULL AND plot_id IS NOT NULL))'
    ))

    # -------------------------------------------------------------------------
    # 6. FOREIGN KEY CONSTRAINT RENAMES
    # We just rename them to match the new table/column names.
    # The FK targets are automatically updated by PostgreSQL when
    # the referenced table is renamed.
    # -------------------------------------------------------------------------

    # plots.forked_from_id FK (already retargeted by table rename)
    # Rename FK constraints to match new naming pattern
    fk_renames = [
        ("plot_collaborators", "plan_collaborators_plan_id_fkey", "plot_collaborators_plot_id_fkey"),
        ("plot_shares", "plan_shares_plan_id_fkey", "plot_shares_plot_id_fkey"),
        ("tasks", "tasks_plan_id_fkey", "tasks_plot_id_fkey"),
        ("phases", "phases_plan_id_fkey", "phases_plot_id_fkey"),
        ("threads", "threads_plan_id_fkey", "threads_plot_id_fkey"),
        ("property_definitions", "property_definitions_plan_id_fkey", "property_definitions_plot_id_fkey"),
        ("domain_events", "domain_events_plan_id_fkey", "domain_events_plot_id_fkey"),
        ("integration_instances", "integration_instances_plan_id_fkey", "integration_instances_plot_id_fkey"),
        ("plots", "plans_forked_from_id_fkey", "plots_forked_from_id_fkey"),
    ]
    for table, old_fk, new_fk in fk_renames:
        if _constraint_exists(conn, table, old_fk):
            _rename_constraint(conn, table, old_fk, new_fk)


def downgrade() -> None:
    conn = op.get_bind()

    # Reverse FK renames
    fk_renames = [
        ("plot_collaborators", "plot_collaborators_plot_id_fkey", "plan_collaborators_plan_id_fkey"),
        ("plot_shares", "plot_shares_plot_id_fkey", "plan_shares_plan_id_fkey"),
        ("tasks", "tasks_plot_id_fkey", "tasks_plan_id_fkey"),
        ("phases", "phases_plot_id_fkey", "phases_plan_id_fkey"),
        ("threads", "threads_plot_id_fkey", "threads_plan_id_fkey"),
        ("property_definitions", "property_definitions_plot_id_fkey", "property_definitions_plan_id_fkey"),
        ("domain_events", "domain_events_plot_id_fkey", "domain_events_plan_id_fkey"),
        ("integration_instances", "integration_instances_plot_id_fkey", "integration_instances_plan_id_fkey"),
        ("plots", "plots_forked_from_id_fkey", "plans_forked_from_id_fkey"),
    ]
    for table, old_fk, new_fk in fk_renames:
        if _constraint_exists(conn, table, old_fk):
            _rename_constraint(conn, table, old_fk, new_fk)

    # Reverse CHECK constraint
    if _constraint_exists(conn, "threads", "chk_thread_scope"):
        conn.execute(text('ALTER TABLE threads DROP CONSTRAINT "chk_thread_scope"'))
    conn.execute(text(
        'ALTER TABLE threads ADD CONSTRAINT "chk_thread_scope" '
        'CHECK ((task_id IS NOT NULL AND plan_id IS NULL) OR '
        '(task_id IS NULL AND plan_id IS NOT NULL))'
    ))

    # Reverse unique constraint renames
    _rename_constraint(conn, "integration_instances", "uq_instance_user_provider_plot", "uq_instance_user_provider_plan")
    _rename_constraint(conn, "property_definitions", "uq_propdef_plot_slug", "uq_propdef_plan_slug")
    _rename_constraint(conn, "phases", "uq_phase_plot_slug", "uq_phase_plan_slug")
    _rename_constraint(conn, "plots", "uq_plot_workspace_slug", "uq_plan_workspace_slug")

    # Reverse index renames
    _rename_index(conn, "ix_instance_plot_active", "ix_instance_plan_active")
    _rename_index(conn, "ix_domain_events_plot_type", "ix_domain_events_plan_type")
    _rename_index(conn, "ix_propdef_plot_system", "ix_propdef_plan_system")
    _rename_index(conn, "ix_propdef_plot_order", "ix_propdef_plan_order")
    _rename_index(conn, "ix_phases_plot_order", "ix_phases_plan_order")
    _rename_index(conn, "ix_tasks_plot_phase_order", "ix_tasks_plan_phase_order")
    _rename_index(conn, "ix_plot_collaborators_email", "ix_plan_collaborators_email")
    _rename_index(conn, "ix_plot_collaborators_user_id", "ix_plan_collaborators_user_id")
    _rename_index(conn, "ix_plot_collaborators_plot_id", "ix_plan_collaborators_plan_id")
    _rename_index(conn, "uq_plot_collaborator_email", "uq_plan_collaborator_email")
    _rename_index(conn, "uq_plot_collaborator_user", "uq_plan_collaborator_user")
    _rename_index(conn, "ix_plots_workspace_favorite", "ix_plans_workspace_favorite")
    _rename_index(conn, "ix_plots_workspace_lifecycle", "ix_plans_workspace_lifecycle")

    # Reverse column renames
    _rename_column(conn, "plots", "plot_score", "plan_score")
    _rename_column(conn, "integration_instances", "plot_id", "plan_id")
    _rename_column(conn, "domain_events", "plot_id", "plan_id")
    _rename_column(conn, "property_definitions", "plot_id", "plan_id")
    _rename_column(conn, "threads", "plot_id", "plan_id")
    _rename_column(conn, "phases", "plot_id", "plan_id")
    _rename_column(conn, "tasks", "plot_id", "plan_id")
    _rename_column(conn, "plot_shares", "plot_id", "plan_id")
    _rename_column(conn, "plot_collaborators", "plot_id", "plan_id")

    # Reverse table renames
    _rename_table(conn, "plot_shares", "plan_shares")
    _rename_table(conn, "plot_collaborators", "plan_collaborators")
    _rename_table(conn, "plots", "plans")
