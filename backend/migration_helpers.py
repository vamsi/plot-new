"""
Alembic Migration Helpers
=========================
Idempotent helpers for PostgreSQL migrations. Import these instead of
copy-pasting existence checks into every migration file.

Usage in a migration:
    from migration_helpers import table_exists, column_exists, ...
"""

from sqlalchemy import inspect, text


def table_exists(conn, name: str) -> bool:
    """Check if a table exists in the database."""
    return name in inspect(conn).get_table_names()


def column_exists(conn, table: str, column: str) -> bool:
    """Check if a column exists on a table."""
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def index_exists(conn, index_name: str) -> bool:
    """Check if an index exists (by name) in any table."""
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def enum_type_exists(conn, enum_name: str) -> bool:
    """Check if a PostgreSQL enum type exists."""
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :name"
    ), {"name": enum_name})
    return result.scalar() is not None


def enum_label_exists(conn, enum_name: str, label: str) -> bool:
    """Check if a label exists on a PostgreSQL enum type."""
    result = conn.execute(text(
        "SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid "
        "WHERE t.typname = :enum_name AND e.enumlabel = :label"
    ), {"enum_name": enum_name, "label": label})
    return result.scalar() is not None


def constraint_exists(conn, table: str, constraint_name: str) -> bool:
    """Check if a constraint exists on a table."""
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint_name})
    return result.scalar() is not None
