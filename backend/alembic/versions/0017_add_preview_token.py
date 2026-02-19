"""Add preview_token and preview_expires_at to plots.

Supports try-before-signup: anonymous users generate a preview plot
with a unique token. On signup they claim it. Unclaimed plots are
cleaned up after expiry.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "plots", "preview_token"):
        op.add_column("plots", sa.Column("preview_token", sa.String(64), nullable=True))
        op.create_index("ix_plots_preview_token", "plots", ["preview_token"], unique=True)

    if not _column_exists(conn, "plots", "preview_expires_at"):
        op.add_column("plots", sa.Column("preview_expires_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "plots", "preview_expires_at"):
        op.drop_column("plots", "preview_expires_at")

    if _column_exists(conn, "plots", "preview_token"):
        op.drop_index("ix_plots_preview_token", table_name="plots")
        op.drop_column("plots", "preview_token")
