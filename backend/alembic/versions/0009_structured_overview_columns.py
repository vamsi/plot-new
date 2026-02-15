"""Replace overview_content with overview_blob, overview_text, overview_html.

overview_blob  – JSONB, tiptap native doc (source of truth for editor init)
overview_text  – Text, plain text for full-text search
overview_html  – Text, pre-rendered HTML for display / shared pages

Existing overview_content data is copied to overview_html before the old
column is dropped.

Revision ID: 0009
Revises: 0008
Create Date: 2026-02-15 00:00:00.000000
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect, text

# revision identifiers, used by Alembic.
revision: str = "0009"
down_revision: Union[str, None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Idempotency helpers
# ---------------------------------------------------------------------------

def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


# ---------------------------------------------------------------------------
# Upgrade
# ---------------------------------------------------------------------------

def upgrade() -> None:
    conn = op.get_bind()

    # 1. Add new columns (guard each independently)
    if not _column_exists(conn, "plans", "overview_blob"):
        op.add_column("plans", sa.Column("overview_blob", sa.JSON(), nullable=True))

    if not _column_exists(conn, "plans", "overview_text"):
        op.add_column("plans", sa.Column("overview_text", sa.Text(), nullable=True))

    if not _column_exists(conn, "plans", "overview_html"):
        op.add_column("plans", sa.Column("overview_html", sa.Text(), nullable=True))

    # 2. Migrate existing data: overview_content → overview_html
    if _column_exists(conn, "plans", "overview_content"):
        conn.execute(text(
            "UPDATE plans SET overview_html = overview_content "
            "WHERE overview_content IS NOT NULL AND overview_html IS NULL"
        ))

        # 3. Drop the old column
        op.drop_column("plans", "overview_content")


# ---------------------------------------------------------------------------
# Downgrade
# ---------------------------------------------------------------------------

def downgrade() -> None:
    conn = op.get_bind()

    # Re-create overview_content from overview_html
    if not _column_exists(conn, "plans", "overview_content"):
        op.add_column("plans", sa.Column("overview_content", sa.Text(), nullable=True))

    if _column_exists(conn, "plans", "overview_html"):
        conn.execute(text(
            "UPDATE plans SET overview_content = overview_html "
            "WHERE overview_html IS NOT NULL AND overview_content IS NULL"
        ))

    # Drop the new columns
    for col in ("overview_blob", "overview_text", "overview_html"):
        if _column_exists(conn, "plans", col):
            op.drop_column("plans", col)
