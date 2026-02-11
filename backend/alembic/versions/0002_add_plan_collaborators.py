"""Add plan_collaborators table.

Revision ID: 0002
Revises: 0001_initial
Create Date: 2026-02-11 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text

# revision identifiers, used by Alembic.
revision: str = '0002'
down_revision: Union[str, None] = '0001_initial'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn, name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.tables "
        "WHERE table_schema = 'public' AND table_name = :name"
    ), {"name": name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # If table already exists (e.g. created by 0001's Base.metadata.create_all()
    # after PlanCollaborator model was added), nothing to do.
    if _table_exists(conn, "plan_collaborators"):
        return

    # Create enum idempotently using PG exception handling.
    # We use raw SQL throughout to avoid SQLAlchemy's sa.Enum auto-creation
    # which ignores create_type=False through Alembic's op.create_table.
    conn.execute(text("""
        DO $$ BEGIN
            CREATE TYPE collaboratorrole AS ENUM ('editor', 'viewer');
        EXCEPTION
            WHEN duplicate_object THEN null;
        END $$;
    """))

    # Create table using raw SQL
    conn.execute(text("""
        CREATE TABLE plan_collaborators (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            added_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
            role collaboratorrole NOT NULL DEFAULT 'editor',
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now(),
            CONSTRAINT uq_plan_collaborator UNIQUE (plan_id, user_id)
        )
    """))
    conn.execute(text(
        "CREATE INDEX ix_plan_collaborators_plan_id ON plan_collaborators (plan_id)"
    ))
    conn.execute(text(
        "CREATE INDEX ix_plan_collaborators_user_id ON plan_collaborators (user_id)"
    ))


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "plan_collaborators"):
        op.drop_table("plan_collaborators")
    conn.execute(text("""
        DO $$ BEGIN
            DROP TYPE collaboratorrole;
        EXCEPTION
            WHEN undefined_object THEN null;
        END $$;
    """))
