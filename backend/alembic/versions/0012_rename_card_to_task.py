"""Rename card to task across all database objects.

Revision ID: 0012
Revises: 0011
"""

from alembic import op
from sqlalchemy import inspect, text

# revision identifiers
revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


# ---------------------------------------------------------------------------
# Helpers – idempotency checks
# ---------------------------------------------------------------------------

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(
        text("SELECT 1 FROM pg_type WHERE typname = :name"),
        {"name": enum_name},
    )
    return result.scalar() is not None


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(
        text(
            "SELECT 1 FROM information_schema.table_constraints "
            "WHERE table_name = :table AND constraint_name = :constraint"
        ),
        {"table": table, "constraint": constraint},
    )
    return result.scalar() is not None


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(
        text("SELECT 1 FROM pg_indexes WHERE indexname = :name"),
        {"name": index_name},
    )
    return result.scalar() is not None


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()

    # ------------------------------------------------------------------
    # 1. Rename child tables first
    # ------------------------------------------------------------------
    if _table_exists(conn, "card_activities") and not _table_exists(conn, "task_activities"):
        op.rename_table("card_activities", "task_activities")

    if _table_exists(conn, "card_dependencies") and not _table_exists(conn, "task_dependencies"):
        op.rename_table("card_dependencies", "task_dependencies")

    # ------------------------------------------------------------------
    # 2. Rename parent table
    # ------------------------------------------------------------------
    if _table_exists(conn, "cards") and not _table_exists(conn, "tasks"):
        op.rename_table("cards", "tasks")

    # ------------------------------------------------------------------
    # 3. Rename columns across all affected tables
    # ------------------------------------------------------------------

    # Determine current table names (may already be renamed on fresh DBs)
    tasks_table = "tasks" if _table_exists(conn, "tasks") else "cards"
    task_deps_table = "task_dependencies" if _table_exists(conn, "task_dependencies") else "card_dependencies"
    task_acts_table = "task_activities" if _table_exists(conn, "task_activities") else "card_activities"

    # tasks.parent_card_id -> tasks.parent_task_id
    if _column_exists(conn, tasks_table, "parent_card_id") and not _column_exists(conn, tasks_table, "parent_task_id"):
        op.alter_column(tasks_table, "parent_card_id", new_column_name="parent_task_id")

    # task_dependencies.card_id -> task_dependencies.task_id
    if _column_exists(conn, task_deps_table, "card_id") and not _column_exists(conn, task_deps_table, "task_id"):
        op.alter_column(task_deps_table, "card_id", new_column_name="task_id")

    # task_activities.card_id -> task_activities.task_id
    if _column_exists(conn, task_acts_table, "card_id") and not _column_exists(conn, task_acts_table, "task_id"):
        op.alter_column(task_acts_table, "card_id", new_column_name="task_id")

    # threads.card_id -> threads.task_id
    if _column_exists(conn, "threads", "card_id") and not _column_exists(conn, "threads", "task_id"):
        op.alter_column("threads", "card_id", new_column_name="task_id")

    # attachments.card_id -> attachments.task_id
    if _column_exists(conn, "attachments", "card_id") and not _column_exists(conn, "attachments", "task_id"):
        op.alter_column("attachments", "card_id", new_column_name="task_id")

    # plans.total_cards -> plans.total_tasks
    if _column_exists(conn, "plans", "total_cards") and not _column_exists(conn, "plans", "total_tasks"):
        op.alter_column("plans", "total_cards", new_column_name="total_tasks")

    # plans.completed_cards -> plans.completed_tasks
    if _column_exists(conn, "plans", "completed_cards") and not _column_exists(conn, "plans", "completed_tasks"):
        op.alter_column("plans", "completed_cards", new_column_name="completed_tasks")

    # ------------------------------------------------------------------
    # 4. Rename indexes
    # ------------------------------------------------------------------
    if _index_exists(conn, "ix_cards_plan_phase_order") and not _index_exists(conn, "ix_tasks_plan_phase_order"):
        conn.execute(text(
            "ALTER INDEX ix_cards_plan_phase_order RENAME TO ix_tasks_plan_phase_order"
        ))

    # ------------------------------------------------------------------
    # 5. Rename constraints (Python-side existence checks)
    # ------------------------------------------------------------------

    # uq_card_dependency -> uq_task_dependency
    if _constraint_exists(conn, task_deps_table, "uq_card_dependency") and not _constraint_exists(conn, task_deps_table, "uq_task_dependency"):
        conn.execute(text(
            "ALTER TABLE task_dependencies RENAME CONSTRAINT uq_card_dependency TO uq_task_dependency"
        ))

    # ------------------------------------------------------------------
    # 6. Drop and re-create chk_thread_scope CHECK constraint
    # ------------------------------------------------------------------
    if _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.drop_constraint("chk_thread_scope", "threads", type_="check")

    # Determine the column name currently in use
    thread_task_col = "task_id" if _column_exists(conn, "threads", "task_id") else "card_id"

    if not _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.create_check_constraint(
            "chk_thread_scope",
            "threads",
            f"({thread_task_col} IS NOT NULL AND plan_id IS NULL) OR ({thread_task_col} IS NULL AND plan_id IS NOT NULL)",
        )

    # ------------------------------------------------------------------
    # 7. Rename PG enum types
    # ------------------------------------------------------------------
    if _enum_type_exists(conn, "cardstatus") and not _enum_type_exists(conn, "taskstatus"):
        conn.execute(text("ALTER TYPE cardstatus RENAME TO taskstatus"))

    if _enum_type_exists(conn, "cardpriority") and not _enum_type_exists(conn, "taskpriority"):
        conn.execute(text("ALTER TYPE cardpriority RENAME TO taskpriority"))


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()

    # ------------------------------------------------------------------
    # 7. Rename PG enum types back
    # ------------------------------------------------------------------
    if _enum_type_exists(conn, "taskstatus") and not _enum_type_exists(conn, "cardstatus"):
        conn.execute(text("ALTER TYPE taskstatus RENAME TO cardstatus"))

    if _enum_type_exists(conn, "taskpriority") and not _enum_type_exists(conn, "cardpriority"):
        conn.execute(text("ALTER TYPE taskpriority RENAME TO cardpriority"))

    # ------------------------------------------------------------------
    # 6. Drop and re-create chk_thread_scope with card_id
    # ------------------------------------------------------------------
    if _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.drop_constraint("chk_thread_scope", "threads", type_="check")

    thread_card_col = "card_id" if _column_exists(conn, "threads", "card_id") else "task_id"

    if not _constraint_exists(conn, "threads", "chk_thread_scope"):
        op.create_check_constraint(
            "chk_thread_scope",
            "threads",
            f"({thread_card_col} IS NOT NULL AND plan_id IS NULL) OR ({thread_card_col} IS NULL AND plan_id IS NOT NULL)",
        )

    # ------------------------------------------------------------------
    # 5. Rename constraints back
    # ------------------------------------------------------------------
    # Determine current table name
    task_deps_table = "card_dependencies" if _table_exists(conn, "card_dependencies") else "task_dependencies"

    if _constraint_exists(conn, task_deps_table, "uq_task_dependency") and not _constraint_exists(conn, task_deps_table, "uq_card_dependency"):
        conn.execute(text(
            f"ALTER TABLE {task_deps_table} RENAME CONSTRAINT uq_task_dependency TO uq_card_dependency"
        ))

    # ------------------------------------------------------------------
    # 4. Rename indexes back
    # ------------------------------------------------------------------
    if _index_exists(conn, "ix_tasks_plan_phase_order") and not _index_exists(conn, "ix_cards_plan_phase_order"):
        conn.execute(text(
            "ALTER INDEX ix_tasks_plan_phase_order RENAME TO ix_cards_plan_phase_order"
        ))

    # ------------------------------------------------------------------
    # 3. Rename columns back
    # ------------------------------------------------------------------
    tasks_table = "tasks" if _table_exists(conn, "tasks") else "cards"
    task_deps_table = "task_dependencies" if _table_exists(conn, "task_dependencies") else "card_dependencies"
    task_acts_table = "task_activities" if _table_exists(conn, "task_activities") else "card_activities"

    # plans.completed_tasks -> plans.completed_cards
    if _column_exists(conn, "plans", "completed_tasks") and not _column_exists(conn, "plans", "completed_cards"):
        op.alter_column("plans", "completed_tasks", new_column_name="completed_cards")

    # plans.total_tasks -> plans.total_cards
    if _column_exists(conn, "plans", "total_tasks") and not _column_exists(conn, "plans", "total_cards"):
        op.alter_column("plans", "total_tasks", new_column_name="total_cards")

    # attachments.task_id -> attachments.card_id
    if _column_exists(conn, "attachments", "task_id") and not _column_exists(conn, "attachments", "card_id"):
        op.alter_column("attachments", "task_id", new_column_name="card_id")

    # threads.task_id -> threads.card_id
    if _column_exists(conn, "threads", "task_id") and not _column_exists(conn, "threads", "card_id"):
        op.alter_column("threads", "task_id", new_column_name="card_id")

    # task_activities.task_id -> card_activities.card_id
    if _column_exists(conn, task_acts_table, "task_id") and not _column_exists(conn, task_acts_table, "card_id"):
        op.alter_column(task_acts_table, "task_id", new_column_name="card_id")

    # task_dependencies.task_id -> card_dependencies.card_id
    if _column_exists(conn, task_deps_table, "task_id") and not _column_exists(conn, task_deps_table, "card_id"):
        op.alter_column(task_deps_table, "task_id", new_column_name="card_id")

    # tasks.parent_task_id -> cards.parent_card_id
    if _column_exists(conn, tasks_table, "parent_task_id") and not _column_exists(conn, tasks_table, "parent_card_id"):
        op.alter_column(tasks_table, "parent_task_id", new_column_name="parent_card_id")

    # ------------------------------------------------------------------
    # 2. Rename parent table back
    # ------------------------------------------------------------------
    if _table_exists(conn, "tasks") and not _table_exists(conn, "cards"):
        op.rename_table("tasks", "cards")

    # ------------------------------------------------------------------
    # 1. Rename child tables back
    # ------------------------------------------------------------------
    if _table_exists(conn, "task_dependencies") and not _table_exists(conn, "card_dependencies"):
        op.rename_table("task_dependencies", "card_dependencies")

    if _table_exists(conn, "task_activities") and not _table_exists(conn, "card_activities"):
        op.rename_table("task_activities", "card_activities")
