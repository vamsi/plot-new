"""Add generation job tracking and artifact generation status columns.

Revision ID: 0022
Revises: 0021
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0022"
down_revision = "0021"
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

    # ── Create generation_jobs table ─────────────────────────────────────
    if not _table_exists(conn, "generation_jobs"):
        op.create_table(
            "generation_jobs",
            sa.Column("id", UUID(as_uuid=True), primary_key=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("created_by_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
            sa.Column("total_artifacts", sa.Integer, nullable=False, server_default="0"),
            sa.Column("completed_artifacts", sa.Integer, nullable=False, server_default="0"),
            sa.Column("failed_artifacts", sa.Integer, nullable=False, server_default="0"),
            sa.Column("cancel_requested", sa.Boolean, nullable=False, server_default="false"),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("error", sa.String(500), nullable=True),
            sa.Column("post_generation_status", sa.String(20), nullable=True),
            sa.Column("state_log", JSONB, server_default="[]"),
        )

    # ── Add post_generation_status to generation_jobs if table already existed ─
    if _table_exists(conn, "generation_jobs"):
        if not _column_exists(conn, "generation_jobs", "post_generation_status"):
            op.add_column("generation_jobs", sa.Column(
                "post_generation_status", sa.String(20), nullable=True,
            ))

    # ── Add generation tracking columns to artifacts ─────────────────────
    if _table_exists(conn, "artifacts"):
        if not _column_exists(conn, "artifacts", "generation_status"):
            op.add_column("artifacts", sa.Column(
                "generation_status", sa.String(20), nullable=False, server_default="completed",
            ))
        if not _column_exists(conn, "artifacts", "generation_started_at"):
            op.add_column("artifacts", sa.Column(
                "generation_started_at", sa.DateTime(timezone=True), nullable=True,
            ))
        if not _column_exists(conn, "artifacts", "generation_error"):
            op.add_column("artifacts", sa.Column(
                "generation_error", sa.String(500), nullable=True,
            ))
        if not _column_exists(conn, "artifacts", "generation_error_code"):
            op.add_column("artifacts", sa.Column(
                "generation_error_code", sa.String(50), nullable=True,
            ))
        if not _column_exists(conn, "artifacts", "generation_job_id"):
            op.add_column("artifacts", sa.Column(
                "generation_job_id", UUID(as_uuid=True),
                sa.ForeignKey("generation_jobs.id", ondelete="SET NULL"),
                nullable=True, index=True,
            ))

    # ── Partial indexes ──────────────────────────────────────────────────
    if not _index_exists(conn, "ix_gen_jobs_user_active"):
        conn.execute(text(
            "CREATE INDEX ix_gen_jobs_user_active "
            "ON generation_jobs(created_by_id, created_at DESC) "
            "WHERE status IN ('pending', 'running')"
        ))

    if not _index_exists(conn, "ix_gen_jobs_plot_active"):
        conn.execute(text(
            "CREATE INDEX ix_gen_jobs_plot_active "
            "ON generation_jobs(plot_id) "
            "WHERE status IN ('pending', 'running')"
        ))

    if not _index_exists(conn, "ix_gen_jobs_heartbeat"):
        conn.execute(text(
            "CREATE INDEX ix_gen_jobs_heartbeat "
            "ON generation_jobs(last_heartbeat_at) "
            "WHERE status = 'running'"
        ))

    if not _index_exists(conn, "ix_artifacts_job_pending"):
        conn.execute(text(
            "CREATE INDEX ix_artifacts_job_pending "
            "ON artifacts(generation_job_id, generation_status) "
            "WHERE generation_job_id IS NOT NULL "
            "AND generation_status IN ('pending', 'generating')"
        ))


def downgrade() -> None:
    conn = op.get_bind()

    # Drop partial indexes
    for idx in ["ix_artifacts_job_pending", "ix_gen_jobs_heartbeat",
                "ix_gen_jobs_plot_active", "ix_gen_jobs_user_active"]:
        if _index_exists(conn, idx):
            op.drop_index(idx)

    # Drop artifact columns
    if _table_exists(conn, "artifacts"):
        for col in ["generation_job_id", "generation_error_code",
                     "generation_error", "generation_started_at", "generation_status"]:
            if _column_exists(conn, "artifacts", col):
                op.drop_column("artifacts", col)

    # Drop generation_jobs table
    if _table_exists(conn, "generation_jobs"):
        op.drop_table("generation_jobs")
