"""Drop workspace tables and columns.

Workspaces are no longer used — plot-first architecture uses
owner + collaborator for access control.

Drops:
- user_workspaces table
- workspaces table
- workspace_id FK on plots, assets, llm_usage
- workspace-related indexes and constraints on plots
"""

from alembic import op
from sqlalchemy import inspect, text


revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :name"
    ), {"name": enum_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # --- Drop workspace-related indexes on plots ---
    if _index_exists(conn, "ix_plots_workspace_lifecycle"):
        op.execute("DROP INDEX ix_plots_workspace_lifecycle")
    if _index_exists(conn, "ix_plots_workspace_favorite"):
        op.execute("DROP INDEX ix_plots_workspace_favorite")

    # --- Drop workspace-related constraints on plots ---
    if _constraint_exists(conn, "plots", "uq_plot_workspace_slug"):
        op.drop_constraint("uq_plot_workspace_slug", "plots", type_="unique")

    # --- Drop workspace_id FK columns ---
    for table in ("plots", "assets", "llm_usage"):
        if _table_exists(conn, table) and _column_exists(conn, table, "workspace_id"):
            # Drop FK constraint first (name varies, use convention)
            fk_name = f"{table}_workspace_id_fkey"
            if _constraint_exists(conn, table, fk_name):
                op.drop_constraint(fk_name, table, type_="foreignkey")
            op.drop_column(table, "workspace_id")

    # --- Drop user_workspaces table ---
    if _table_exists(conn, "user_workspaces"):
        op.drop_table("user_workspaces")

    # --- Drop workspaces table ---
    if _table_exists(conn, "workspaces"):
        op.drop_table("workspaces")

    # --- Drop workspacerole enum type ---
    if _enum_type_exists(conn, "workspacerole"):
        op.execute("DROP TYPE workspacerole")


def downgrade() -> None:
    # One-way migration — workspace tables are not recreated.
    pass
