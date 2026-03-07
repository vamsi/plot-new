"""Task comments — unified comment stream for tasks.

Revision ID: 0026
Revises: 0025
"""

from alembic import op
from sqlalchemy import inspect, text

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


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

    # On a fresh DB, 0001's Base.metadata.create_all() already created the
    # table + enum types from current model definitions.  Skip everything.
    if _table_exists(conn, "task_comments"):
        return

    # Enum types — use raw DDL so we control creation completely.
    if not _enum_type_exists(conn, "authortype"):
        conn.execute(text("CREATE TYPE authortype AS ENUM ('user', 'agent', 'system')"))

    if not _enum_type_exists(conn, "contenttype"):
        conn.execute(text(
            "CREATE TYPE contenttype AS ENUM "
            "('text', 'agent_update', 'agent_suggestion', 'agent_summary', "
            "'agent_blocker', 'agent_action_result')"
        ))

    # Create table using raw DDL to avoid SQLAlchemy's Enum DDL events
    # (sa.Enum with create_type=False still fires _on_table_create internally)
    conn.execute(text("""
        CREATE TABLE task_comments (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            body TEXT NOT NULL,
            body_html TEXT,
            author_type authortype NOT NULL DEFAULT 'user',
            content_type contenttype NOT NULL DEFAULT 'text',
            structured_data JSONB,
            mentioned_user_ids UUID[] NOT NULL DEFAULT '{}',
            mentions_agent BOOLEAN NOT NULL DEFAULT false,
            parent_comment_id UUID REFERENCES task_comments(id) ON DELETE CASCADE,
            deleted_at TIMESTAMPTZ,
            task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            user_id UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """))

    # Indexes
    for idx_sql in [
        "CREATE INDEX ix_task_comments_task_id ON task_comments (task_id)",
        "CREATE INDEX ix_task_comments_user_id ON task_comments (user_id)",
        "CREATE INDEX ix_task_comments_task_created ON task_comments (task_id, created_at)",
        "CREATE INDEX ix_task_comments_parent ON task_comments (parent_comment_id)",
        "CREATE INDEX ix_task_comments_author_type ON task_comments (author_type)",
    ]:
        if not _index_exists(conn, idx_sql.split()[2]):
            conn.execute(text(idx_sql))


def downgrade() -> None:
    conn = op.get_bind()

    if _table_exists(conn, "task_comments"):
        op.drop_table("task_comments")

    if _enum_type_exists(conn, "contenttype"):
        conn.execute(text("DROP TYPE contenttype"))

    if _enum_type_exists(conn, "authortype"):
        conn.execute(text("DROP TYPE authortype"))
