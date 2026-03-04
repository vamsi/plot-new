"""Add fork_count to plot_shares and create plot_forks audit table.

Revision ID: 0020
Revises: 0019
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect
from sqlalchemy.dialects.postgresql import UUID

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Add fork_count counter to plot_shares
    if not _column_exists(conn, "plot_shares", "fork_count"):
        op.add_column(
            "plot_shares",
            sa.Column("fork_count", sa.Integer(), nullable=False, server_default="0"),
        )

    # 2. Create plot_forks audit table
    if not _table_exists(conn, "plot_forks"):
        op.create_table(
            "plot_forks",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("original_plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="SET NULL"), nullable=True),
            sa.Column("forked_plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="SET NULL"), nullable=True),
            sa.Column("share_id", UUID(as_uuid=True), sa.ForeignKey("plot_shares.id", ondelete="SET NULL"), nullable=True),
            sa.Column("share_token", sa.String(32), nullable=True),
            sa.Column("forked_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("now()")),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.text("now()")),
        )
        op.create_index("ix_plot_forks_original_plot_id", "plot_forks", ["original_plot_id"])
        op.create_index("ix_plot_forks_forked_by_id", "plot_forks", ["forked_by_id"])
        op.create_index("ix_plot_forks_forked_plot_id", "plot_forks", ["forked_plot_id"])
        op.create_index("ix_plot_forks_share_id", "plot_forks", ["share_id"])


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "plot_forks"):
        op.drop_table("plot_forks")
    if _column_exists(conn, "plot_shares", "fork_count"):
        op.drop_column("plot_shares", "fork_count")
