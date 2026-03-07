"""Comment reactions — emoji reactions on comments.

Revision ID: 0027
Revises: 0026
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    if _table_exists(conn, "comment_reactions"):
        return

    conn.execute(text("""
        CREATE TABLE comment_reactions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            comment_id UUID NOT NULL REFERENCES task_comments(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            emoji VARCHAR(16) NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_comment_reaction_user_emoji UNIQUE (comment_id, user_id, emoji)
        )
    """))

    for idx_sql in [
        "CREATE INDEX ix_comment_reactions_comment ON comment_reactions (comment_id)",
        "CREATE INDEX ix_comment_reactions_user_id ON comment_reactions (user_id)",
    ]:
        if not _index_exists(conn, idx_sql.split()[2]):
            conn.execute(text(idx_sql))


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "comment_reactions"):
        op.drop_table("comment_reactions")
