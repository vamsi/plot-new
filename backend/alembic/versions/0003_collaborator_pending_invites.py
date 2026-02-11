"""Add pending invite support for plan collaborators.

Make user_id nullable, add email column, update constraints/indexes.

Revision ID: 0003
Revises: 0002
Create Date: 2026-02-11 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text

# revision identifiers, used by Alembic.
revision: str = '0003'
down_revision: Union[str, None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn, name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.tables "
        "WHERE table_schema = 'public' AND table_name = :name"
    ), {"name": name})
    return result.scalar() is not None


def _column_exists(conn, table: str, column: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = :table AND column_name = :column"
    ), {"table": table, "column": column})
    return result.scalar() is not None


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


def upgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "plan_collaborators"):
        return  # Table doesn't exist yet; 0001/0002 will create it with new schema

    # 1. Make user_id nullable
    #    Check current nullability before altering
    result = conn.execute(text(
        "SELECT is_nullable FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = 'plan_collaborators' "
        "AND column_name = 'user_id'"
    ))
    row = result.fetchone()
    if row and row[0] == 'NO':
        conn.execute(text(
            "ALTER TABLE plan_collaborators ALTER COLUMN user_id DROP NOT NULL"
        ))

    # 2. Add email column if it doesn't exist
    if not _column_exists(conn, "plan_collaborators", "email"):
        conn.execute(text(
            "ALTER TABLE plan_collaborators ADD COLUMN email VARCHAR(255)"
        ))

    # 3. Backfill email from users table for existing rows
    conn.execute(text(
        "UPDATE plan_collaborators pc SET email = u.email "
        "FROM users u WHERE pc.user_id = u.id AND pc.email IS NULL"
    ))

    # 4. Drop old unique constraint (plan_id, user_id)
    if _constraint_exists(conn, "plan_collaborators", "uq_plan_collaborator"):
        conn.execute(text(
            "ALTER TABLE plan_collaborators DROP CONSTRAINT uq_plan_collaborator"
        ))

    # 5. Create partial unique index for resolved invites (user_id IS NOT NULL)
    if not _index_exists(conn, "uq_plan_collaborator_user"):
        conn.execute(text(
            "CREATE UNIQUE INDEX uq_plan_collaborator_user "
            "ON plan_collaborators (plan_id, user_id) WHERE user_id IS NOT NULL"
        ))

    # 6. Create partial unique index for pending invites (email-based, user_id IS NULL)
    if not _index_exists(conn, "uq_plan_collaborator_email"):
        conn.execute(text(
            "CREATE UNIQUE INDEX uq_plan_collaborator_email "
            "ON plan_collaborators (plan_id, email) WHERE email IS NOT NULL AND user_id IS NULL"
        ))

    # 7. Create index for email lookup on pending invites
    if not _index_exists(conn, "ix_plan_collaborators_email"):
        conn.execute(text(
            "CREATE INDEX ix_plan_collaborators_email "
            "ON plan_collaborators (email) WHERE email IS NOT NULL AND user_id IS NULL"
        ))


def downgrade() -> None:
    conn = op.get_bind()

    if not _table_exists(conn, "plan_collaborators"):
        return

    # Drop new indexes
    if _index_exists(conn, "ix_plan_collaborators_email"):
        conn.execute(text("DROP INDEX ix_plan_collaborators_email"))
    if _index_exists(conn, "uq_plan_collaborator_email"):
        conn.execute(text("DROP INDEX uq_plan_collaborator_email"))
    if _index_exists(conn, "uq_plan_collaborator_user"):
        conn.execute(text("DROP INDEX uq_plan_collaborator_user"))

    # Remove email column
    if _column_exists(conn, "plan_collaborators", "email"):
        conn.execute(text("ALTER TABLE plan_collaborators DROP COLUMN email"))

    # Delete rows with NULL user_id (pending invites can't be restored)
    conn.execute(text("DELETE FROM plan_collaborators WHERE user_id IS NULL"))

    # Restore NOT NULL on user_id
    conn.execute(text(
        "ALTER TABLE plan_collaborators ALTER COLUMN user_id SET NOT NULL"
    ))

    # Restore original unique constraint
    if not _constraint_exists(conn, "plan_collaborators", "uq_plan_collaborator"):
        conn.execute(text(
            "ALTER TABLE plan_collaborators "
            "ADD CONSTRAINT uq_plan_collaborator UNIQUE (plan_id, user_id)"
        ))
