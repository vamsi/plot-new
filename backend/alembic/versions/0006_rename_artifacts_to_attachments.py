"""Rename artifacts to attachments.

Revision ID: 0006_rename_attachments
Revises: 0005_date_columns
Create Date: 2026-02-10

Note: Because the initial migration (0001) uses Base.metadata.create_all() with
current model definitions, databases created after the code rename already have
the new names. This migration is idempotent — it only renames if the old names
still exist.
"""
from alembic import op
from sqlalchemy import inspect, text

# revision identifiers
revision = '0006_rename_attachments'
down_revision = '0005_date_columns'
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    insp = inspect(conn)
    return name in insp.get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    insp = inspect(conn)
    columns = [c["name"] for c in insp.get_columns(table)]
    return column in columns


def _enum_label_exists(conn, enum_name: str, label: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid "
        "WHERE t.typname = :enum_name AND e.enumlabel = :label"
    ), {"enum_name": enum_name, "label": label})
    return result.scalar() is not None


def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :enum_name"
    ), {"enum_name": enum_name})
    return result.scalar() is not None


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Rename tables
    if _table_exists(conn, 'artifacts'):
        op.rename_table('artifacts', 'attachments')
    if _table_exists(conn, 'artifact_versions'):
        op.rename_table('artifact_versions', 'attachment_versions')

    # 2. Rename columns
    if _table_exists(conn, 'attachments') and _column_exists(conn, 'attachments', 'artifact_type'):
        op.alter_column('attachments', 'artifact_type', new_column_name='attachment_type')
    if _table_exists(conn, 'attachment_versions') and _column_exists(conn, 'attachment_versions', 'artifact_id'):
        op.alter_column('attachment_versions', 'artifact_id', new_column_name='attachment_id')
    if _table_exists(conn, 'messages') and _column_exists(conn, 'messages', 'artifact_ids'):
        op.alter_column('messages', 'artifact_ids', new_column_name='attachment_ids')

    # 3. Rename the PostgreSQL enum type
    if _enum_type_exists(conn, 'artifacttype'):
        op.execute("ALTER TYPE artifacttype RENAME TO attachmenttype")

    # 4. Rename the ActivityType enum value
    if _enum_label_exists(conn, 'activitytype', 'artifact_added'):
        op.execute("ALTER TYPE activitytype RENAME VALUE 'artifact_added' TO 'attachment_added'")

    # 5. Rename indexes (IF EXISTS handles missing ones)
    op.execute("ALTER INDEX IF EXISTS ix_artifacts_card_id RENAME TO ix_attachments_card_id")
    op.execute("ALTER INDEX IF EXISTS ix_artifacts_created_by_id RENAME TO ix_attachments_created_by_id")
    op.execute("ALTER INDEX IF EXISTS ix_artifacts_generated_by_message_id RENAME TO ix_attachments_generated_by_message_id")
    op.execute("ALTER INDEX IF EXISTS ix_artifact_versions_artifact_id RENAME TO ix_attachment_versions_attachment_id")
    op.execute("ALTER INDEX IF EXISTS ix_artifact_versions_created_by_id RENAME TO ix_attachment_versions_created_by_id")

    # 6. Rename foreign key constraint
    if _constraint_exists(conn, 'attachment_versions', 'artifact_versions_artifact_id_fkey'):
        op.execute(
            "ALTER TABLE attachment_versions "
            "RENAME CONSTRAINT artifact_versions_artifact_id_fkey "
            "TO attachment_versions_attachment_id_fkey"
        )


def downgrade() -> None:
    conn = op.get_bind()

    # 6. Rename foreign key constraint back
    if _constraint_exists(conn, 'attachment_versions', 'attachment_versions_attachment_id_fkey'):
        op.execute(
            "ALTER TABLE attachment_versions "
            "RENAME CONSTRAINT attachment_versions_attachment_id_fkey "
            "TO artifact_versions_artifact_id_fkey"
        )

    # 5. Rename indexes back
    op.execute("ALTER INDEX IF EXISTS ix_attachments_card_id RENAME TO ix_artifacts_card_id")
    op.execute("ALTER INDEX IF EXISTS ix_attachments_created_by_id RENAME TO ix_artifacts_created_by_id")
    op.execute("ALTER INDEX IF EXISTS ix_attachments_generated_by_message_id RENAME TO ix_artifacts_generated_by_message_id")
    op.execute("ALTER INDEX IF EXISTS ix_attachment_versions_attachment_id RENAME TO ix_artifact_versions_artifact_id")
    op.execute("ALTER INDEX IF EXISTS ix_attachment_versions_created_by_id RENAME TO ix_artifact_versions_created_by_id")

    # 4. Rename the ActivityType enum value back
    if _enum_label_exists(conn, 'activitytype', 'attachment_added'):
        op.execute("ALTER TYPE activitytype RENAME VALUE 'attachment_added' TO 'artifact_added'")

    # 3. Rename the PostgreSQL enum type back
    if _enum_type_exists(conn, 'attachmenttype'):
        op.execute("ALTER TYPE attachmenttype RENAME TO artifacttype")

    # 2. Rename columns back
    if _column_exists(conn, 'messages', 'attachment_ids'):
        op.alter_column('messages', 'attachment_ids', new_column_name='artifact_ids')
    if _column_exists(conn, 'attachment_versions', 'attachment_id'):
        op.alter_column('attachment_versions', 'attachment_id', new_column_name='artifact_id')
    if _column_exists(conn, 'attachments', 'attachment_type'):
        op.alter_column('attachments', 'attachment_type', new_column_name='artifact_type')

    # 1. Rename tables back
    if _table_exists(conn, 'attachment_versions'):
        op.rename_table('attachment_versions', 'artifact_versions')
    if _table_exists(conn, 'attachments'):
        op.rename_table('attachments', 'artifacts')
