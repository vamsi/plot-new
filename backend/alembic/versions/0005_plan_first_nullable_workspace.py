"""Make workspace_id nullable on plans, llm_usage, assets.

Plan-first architecture: plans exist independently of workspaces.
workspace_id becomes optional (for future Spaces feature).

Revision ID: 0005
Revises: 0004
Create Date: 2026-02-11 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import inspect, text

# revision identifiers
revision: str = "0005"
down_revision: Union[str, None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_is_nullable(conn, table: str, column: str) -> bool:
    """Check if a column is already nullable."""
    cols = inspect(conn).get_columns(table)
    for c in cols:
        if c["name"] == column:
            return c["nullable"]
    return False


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    # Make workspace_id nullable on plans
    if _column_exists(conn, "plans", "workspace_id") and not _column_is_nullable(conn, "plans", "workspace_id"):
        op.alter_column("plans", "workspace_id", nullable=True)

    # Make workspace_id nullable on llm_usage
    if _column_exists(conn, "llm_usage", "workspace_id") and not _column_is_nullable(conn, "llm_usage", "workspace_id"):
        op.alter_column("llm_usage", "workspace_id", nullable=True)

    # Make workspace_id nullable on assets
    if _column_exists(conn, "assets", "workspace_id") and not _column_is_nullable(conn, "assets", "workspace_id"):
        op.alter_column("assets", "workspace_id", nullable=True)

    # Drop the CASCADE foreign key on plans.workspace_id and replace with SET NULL
    # This is idempotent — check constraint name first
    from sqlalchemy import text as sa_text
    result = conn.execute(sa_text(
        "SELECT conname FROM pg_constraint "
        "WHERE conrelid = 'plans'::regclass AND contype = 'f' "
        "AND array_to_string(conkey, ',') = ("
        "  SELECT attnum::text FROM pg_attribute "
        "  WHERE attrelid = 'plans'::regclass AND attname = 'workspace_id'"
        ")"
    ))
    fk_row = result.first()
    if fk_row:
        fk_name = fk_row[0]
        op.drop_constraint(fk_name, "plans", type_="foreignkey")
        op.create_foreign_key(
            "fk_plans_workspace_id",
            "plans",
            "workspaces",
            ["workspace_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    conn = op.get_bind()

    # Revert workspace_id to NOT NULL (would fail if NULLs exist)
    if _column_exists(conn, "plans", "workspace_id"):
        op.alter_column("plans", "workspace_id", nullable=False)
    if _column_exists(conn, "llm_usage", "workspace_id"):
        op.alter_column("llm_usage", "workspace_id", nullable=False)
    if _column_exists(conn, "assets", "workspace_id"):
        op.alter_column("assets", "workspace_id", nullable=False)
