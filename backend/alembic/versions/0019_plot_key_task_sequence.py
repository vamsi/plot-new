"""Add plot key, task_counter, and task sequence_number.

Revision ID: 0019
Revises: 0018
"""
import re
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text


# revision identifiers
revision = "0019"
down_revision = "0018"

_STOP_WORDS = frozenset({
    "a", "an", "the", "of", "for", "and", "in", "to", "at", "on",
    "by", "is", "it", "my", "or", "so", "up", "do", "no", "we",
})


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None


def _derive_key(name: str) -> str:
    """Derive a 2-char key candidate from a plot name."""
    words = re.findall(r"[A-Za-z]+", name or "")
    significant = [w for w in words if w.lower() not in _STOP_WORDS]
    if not significant:
        significant = words
    if len(significant) >= 2:
        return (significant[0][0] + significant[1][0]).upper()
    elif significant:
        word = significant[0].upper()
        return word[:2] if len(word) >= 2 else word + "A"
    return "PL"


def upgrade() -> None:
    conn = op.get_bind()

    # --- Plot columns ---
    if not _column_exists(conn, "plots", "key"):
        op.add_column("plots", sa.Column("key", sa.String(10), nullable=True))

    if not _column_exists(conn, "plots", "task_counter"):
        op.add_column("plots", sa.Column("task_counter", sa.Integer(), nullable=True))

    # --- Task columns ---
    if not _column_exists(conn, "tasks", "sequence_number"):
        op.add_column("tasks", sa.Column("sequence_number", sa.Integer(), nullable=True))

    # --- Backfill plots ---
    # Get all plots that need a key
    plots = conn.execute(text(
        "SELECT id, name FROM plots WHERE key IS NULL ORDER BY created_at"
    )).fetchall()

    used_keys = set()
    # Also grab already-used keys
    existing_keys = conn.execute(text(
        "SELECT key FROM plots WHERE key IS NOT NULL"
    )).fetchall()
    for row in existing_keys:
        used_keys.add(row[0])

    import random
    import string

    for plot_id, name in plots:
        candidate = _derive_key(name)
        attempt = 0
        while candidate in used_keys and attempt < 20:
            attempt += 1
            if attempt <= 3:
                # Try expanding with letters from name
                base = _derive_key(name)
                words = re.findall(r"[A-Za-z]+", name or "")
                sig = [w for w in words if w.lower() not in _STOP_WORDS] or words
                longest = max(sig, key=len) if sig else ""
                if len(longest) > attempt:
                    candidate = (base + longest[attempt]).upper()[:5]
                else:
                    candidate = base + random.choice(string.ascii_uppercase)
            else:
                candidate = random.choice(string.ascii_uppercase) + "".join(
                    random.choices(string.ascii_uppercase + string.digits, k=min(attempt, 4))
                )[:5]

        used_keys.add(candidate)
        conn.execute(text(
            "UPDATE plots SET key = :key, task_counter = 0 WHERE id = :pid"
        ), {"key": candidate, "pid": plot_id})

    # --- Backfill task sequence numbers ---
    # Single-pass: assign sequence numbers using ROW_NUMBER() window function
    conn.execute(text(
        "UPDATE tasks SET sequence_number = sub.rn "
        "FROM ("
        "  SELECT id, ROW_NUMBER() OVER (PARTITION BY plot_id ORDER BY created_at) AS rn "
        "  FROM tasks WHERE sequence_number IS NULL"
        ") sub "
        "WHERE tasks.id = sub.id"
    ))

    # Update task_counter on each plot to the max assigned sequence number
    conn.execute(text(
        "UPDATE plots SET task_counter = COALESCE(sub.max_seq, 0) "
        "FROM ("
        "  SELECT plot_id, MAX(sequence_number) AS max_seq "
        "  FROM tasks WHERE sequence_number IS NOT NULL "
        "  GROUP BY plot_id"
        ") sub "
        "WHERE plots.id = sub.plot_id AND (plots.task_counter IS NULL OR plots.task_counter = 0)"
    ))

    # --- Set NOT NULL and add constraints ---
    # Set default for any remaining nulls
    conn.execute(text(
        "UPDATE plots SET key = 'PL' || SUBSTRING(id::text, 1, 3) WHERE key IS NULL"
    ))
    conn.execute(text(
        "UPDATE plots SET task_counter = 0 WHERE task_counter IS NULL"
    ))
    conn.execute(text(
        "UPDATE tasks SET sequence_number = 0 WHERE sequence_number IS NULL"
    ))

    op.alter_column("plots", "key", nullable=False)
    op.alter_column("plots", "task_counter", nullable=False, server_default="0")
    op.alter_column("tasks", "sequence_number", nullable=False)

    # Add unique constraint and index for plot key
    if not _constraint_exists(conn, "plots", "uq_plot_key"):
        op.create_unique_constraint("uq_plot_key", "plots", ["key"])

    # Add index if not exists
    conn.execute(text(
        "CREATE INDEX IF NOT EXISTS ix_plots_key ON plots (key)"
    ))

    # Add unique constraint for task sequence within plot
    if not _constraint_exists(conn, "tasks", "uq_task_plot_sequence"):
        op.create_unique_constraint("uq_task_plot_sequence", "tasks", ["plot_id", "sequence_number"])


def downgrade() -> None:
    conn = op.get_bind()

    if _constraint_exists(conn, "tasks", "uq_task_plot_sequence"):
        op.drop_constraint("uq_task_plot_sequence", "tasks")

    if _column_exists(conn, "tasks", "sequence_number"):
        op.drop_column("tasks", "sequence_number")

    conn.execute(text("DROP INDEX IF EXISTS ix_plots_key"))
    if _constraint_exists(conn, "plots", "uq_plot_key"):
        op.drop_constraint("uq_plot_key", "plots")

    if _column_exists(conn, "plots", "task_counter"):
        op.drop_column("plots", "task_counter")

    if _column_exists(conn, "plots", "key"):
        op.drop_column("plots", "key")
