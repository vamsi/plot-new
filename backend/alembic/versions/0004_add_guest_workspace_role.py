"""Add GUEST value to workspacerole enum.

Guest users are added to workspaces via plan collaborator invites.
They can only access plans they are explicitly collaborators on.

Revision ID: 0004
Revises: 0003
Create Date: 2026-02-11 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text

# revision identifiers, used by Alembic.
revision: str = '0004'
down_revision: Union[str, None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _enum_label_exists(conn, enum_name: str, label: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid "
        "WHERE t.typname = :enum_name AND e.enumlabel = :label"
    ), {"enum_name": enum_name, "label": label})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()
    if not _enum_label_exists(conn, 'workspacerole', 'guest'):
        conn.execute(text("ALTER TYPE workspacerole ADD VALUE 'guest'"))


def downgrade() -> None:
    # PostgreSQL does not support removing values from enums.
    # guest rows would need to be migrated to 'viewer' before dropping the type.
    pass
