"""Add unified token tracking: UserTokenAccount table, plot_id/task_id on llm_usage, backfill.

Revision ID: 0005
Revises: 0004
"""
from alembic import op
from sqlalchemy import inspect, text
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def _index_exists(conn, index_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": index_name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # ── 1. Create user_token_accounts table ──
    if not _table_exists(conn, "user_token_accounts"):
        op.create_table(
            "user_token_accounts",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False),
            sa.Column("total_input_tokens", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_output_tokens", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_tokens", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_cost_cents", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_requests", sa.Integer, nullable=False, server_default="0"),
        )
        op.create_index("ix_user_token_accounts_user_id", "user_token_accounts", ["user_id"])

    # ── 2. Add plot_id column to llm_usage ──
    if not _column_exists(conn, "llm_usage", "plot_id"):
        op.add_column("llm_usage", sa.Column("plot_id", UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(
            "fk_llm_usage_plot_id", "llm_usage", "plots",
            ["plot_id"], ["id"], ondelete="SET NULL",
        )
        if not _index_exists(conn, "ix_llm_usage_plot_id"):
            op.create_index("ix_llm_usage_plot_id", "llm_usage", ["plot_id"])

    # ── 3. Add task_id column to llm_usage ──
    if not _column_exists(conn, "llm_usage", "task_id"):
        op.add_column("llm_usage", sa.Column("task_id", UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(
            "fk_llm_usage_task_id", "llm_usage", "tasks",
            ["task_id"], ["id"], ondelete="SET NULL",
        )
        if not _index_exists(conn, "ix_llm_usage_task_id"):
            op.create_index("ix_llm_usage_task_id", "llm_usage", ["task_id"])

    # ── 4. Backfill task_id from extra_data->>'task_id' (artifact records) ──
    conn.execute(text("""
        UPDATE llm_usage
        SET task_id = (extra_data->>'task_id')::uuid
        WHERE task_id IS NULL
          AND extra_data->>'task_id' IS NOT NULL
          AND (extra_data->>'task_id') ~ '^[0-9a-f]{8}-'
          AND EXISTS (SELECT 1 FROM tasks WHERE tasks.id = (extra_data->>'task_id')::uuid)
    """))

    # ── 5. Backfill plot_id from thread → task → plot (chat records) ──
    conn.execute(text("""
        UPDATE llm_usage u
        SET plot_id = COALESCE(t_direct.plot_id, task_via_thread.plot_id)
        FROM threads t_direct
        LEFT JOIN tasks task_via_thread ON t_direct.task_id = task_via_thread.id
        WHERE u.thread_id = t_direct.id
          AND u.plot_id IS NULL
    """))

    # ── 6. Backfill plot_id from task_id → task.plot_id (artifact records) ──
    conn.execute(text("""
        UPDATE llm_usage u
        SET plot_id = t.plot_id
        FROM tasks t
        WHERE u.task_id = t.id
          AND u.plot_id IS NULL
          AND u.task_id IS NOT NULL
    """))

    # ── 7. Bootstrap UserTokenAccount rows for existing users ──
    conn.execute(text("""
        INSERT INTO user_token_accounts (id, user_id, total_input_tokens, total_output_tokens, total_tokens, total_cost_cents, total_requests, created_at, updated_at)
        SELECT
            gen_random_uuid(),
            u.id,
            COALESCE(agg.sum_input, 0),
            COALESCE(agg.sum_output, 0),
            COALESCE(agg.sum_total, 0),
            0,
            COALESCE(agg.cnt, 0),
            NOW(),
            NOW()
        FROM users u
        LEFT JOIN (
            SELECT user_id,
                   SUM(input_tokens) AS sum_input,
                   SUM(output_tokens) AS sum_output,
                   SUM(total_tokens) AS sum_total,
                   COUNT(*) AS cnt
            FROM llm_usage
            GROUP BY user_id
        ) agg ON agg.user_id = u.id
        WHERE NOT EXISTS (
            SELECT 1 FROM user_token_accounts uta WHERE uta.user_id = u.id
        )
    """))


def downgrade() -> None:
    conn = op.get_bind()

    # Remove columns from llm_usage
    if _column_exists(conn, "llm_usage", "task_id"):
        op.drop_constraint("fk_llm_usage_task_id", "llm_usage", type_="foreignkey")
        op.drop_index("ix_llm_usage_task_id", table_name="llm_usage")
        op.drop_column("llm_usage", "task_id")

    if _column_exists(conn, "llm_usage", "plot_id"):
        op.drop_constraint("fk_llm_usage_plot_id", "llm_usage", type_="foreignkey")
        op.drop_index("ix_llm_usage_plot_id", table_name="llm_usage")
        op.drop_column("llm_usage", "plot_id")

    # Drop table
    if _table_exists(conn, "user_token_accounts"):
        op.drop_table("user_token_accounts")
