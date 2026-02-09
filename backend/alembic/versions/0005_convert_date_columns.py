"""Convert date string columns to Date type.

Three-step migration:
  1. Clean up any malformed date data (set to NULL)
  2. Convert column type from VARCHAR to DATE
  3. Downgrade reverses cleanly

Revision ID: 0005_date_columns
Revises: 0004_composite_indexes
Create Date: 2026-02-09 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0005_date_columns'
down_revision: Union[str, None] = '0004_composite_indexes'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()

    # Step 1: Null out any malformed dates that would fail the cast.
    # Valid format: exactly YYYY-MM-DD (10 chars, matches date pattern).
    for table, col in [
        ("plans", "start_date"),
        ("plans", "end_date"),
        ("cards", "due_date"),
    ]:
        # Null out empty strings
        bind.execute(
            sa.text(f"UPDATE {table} SET {col} = NULL WHERE {col} = ''")
        )
        # Null out anything that isn't a valid YYYY-MM-DD pattern
        bind.execute(
            sa.text(
                f"UPDATE {table} SET {col} = NULL "
                f"WHERE {col} IS NOT NULL "
                f"AND {col} !~ '^\\d{{4}}-\\d{{2}}-\\d{{2}}$'"
            )
        )
        # Null out syntactically correct but semantically invalid dates
        # (e.g. 2024-13-45) by attempting a safe cast
        bind.execute(
            sa.text(
                f"UPDATE {table} SET {col} = NULL "
                f"WHERE {col} IS NOT NULL "
                f"AND NOT (CASE "
                f"  WHEN {col} ~ '^\\d{{4}}-\\d{{2}}-\\d{{2}}$' "
                f"  THEN ({col}::date IS NOT NULL) "
                f"  ELSE false END)"
            )
        )

    # Step 2: Convert column types — data is now guaranteed clean.
    op.execute(
        "ALTER TABLE plans ALTER COLUMN start_date TYPE DATE "
        "USING start_date::date"
    )
    op.execute(
        "ALTER TABLE plans ALTER COLUMN end_date TYPE DATE "
        "USING end_date::date"
    )
    op.execute(
        "ALTER TABLE cards ALTER COLUMN due_date TYPE DATE "
        "USING due_date::date"
    )


def downgrade() -> None:
    # Revert DATE -> VARCHAR(10), casting dates back to ISO strings.
    op.execute(
        "ALTER TABLE plans ALTER COLUMN start_date TYPE VARCHAR(10) "
        "USING start_date::text"
    )
    op.execute(
        "ALTER TABLE plans ALTER COLUMN end_date TYPE VARCHAR(10) "
        "USING end_date::text"
    )
    op.execute(
        "ALTER TABLE cards ALTER COLUMN due_date TYPE VARCHAR(10) "
        "USING due_date::text"
    )
