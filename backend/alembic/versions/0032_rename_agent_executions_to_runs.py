"""Rename agent_executions → agent_runs, execution_count → run_count, etc.

Revision ID: 0032
Revises: 0031
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0032"
down_revision = "0031"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # Rename table agent_executions → agent_runs
    if _table_exists(conn, "agent_executions") and not _table_exists(conn, "agent_runs"):
        op.rename_table("agent_executions", "agent_runs")

    # Rename index
    if _index_exists(conn, "ix_agent_executions_agent_id") and not _index_exists(conn, "ix_agent_runs_agent_id"):
        conn.execute(text("ALTER INDEX ix_agent_executions_agent_id RENAME TO ix_agent_runs_agent_id"))

    # Rename columns on custom_agents
    if _table_exists(conn, "custom_agents"):
        if _column_exists(conn, "custom_agents", "execution_count") and not _column_exists(conn, "custom_agents", "run_count"):
            op.alter_column("custom_agents", "execution_count", new_column_name="run_count")
        if _column_exists(conn, "custom_agents", "last_executed_at") and not _column_exists(conn, "custom_agents", "last_run_at"):
            op.alter_column("custom_agents", "last_executed_at", new_column_name="last_run_at")


def downgrade() -> None:
    conn = op.get_bind()

    # Reverse column renames
    if _table_exists(conn, "custom_agents"):
        if _column_exists(conn, "custom_agents", "run_count") and not _column_exists(conn, "custom_agents", "execution_count"):
            op.alter_column("custom_agents", "run_count", new_column_name="execution_count")
        if _column_exists(conn, "custom_agents", "last_run_at") and not _column_exists(conn, "custom_agents", "last_executed_at"):
            op.alter_column("custom_agents", "last_run_at", new_column_name="last_executed_at")

    # Reverse index rename
    if _index_exists(conn, "ix_agent_runs_agent_id") and not _index_exists(conn, "ix_agent_executions_agent_id"):
        conn.execute(text("ALTER INDEX ix_agent_runs_agent_id RENAME TO ix_agent_executions_agent_id"))

    # Reverse table rename
    if _table_exists(conn, "agent_runs") and not _table_exists(conn, "agent_executions"):
        op.rename_table("agent_runs", "agent_executions")
