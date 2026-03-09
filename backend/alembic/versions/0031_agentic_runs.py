"""Agentic runs: PlotRun + RunStep tables.

Revision ID: 0031
Revises: 0030
Create Date: 2026-03-09
"""
from alembic import op
from sqlalchemy import inspect, text

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    # ── plot_runs ──
    if not _table_exists(conn, "plot_runs"):
        conn.execute(text("""
            CREATE TABLE plot_runs (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                plot_id UUID NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
                created_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                total_steps INTEGER DEFAULT 0,
                completed_steps INTEGER DEFAULT 0,
                failed_steps INTEGER DEFAULT 0,
                shared_context JSONB DEFAULT '[]'::jsonb,
                run_plan JSONB DEFAULT '{}'::jsonb,
                max_concurrency INTEGER DEFAULT 5,
                auto_approve BOOLEAN DEFAULT FALSE,
                cancel_requested BOOLEAN DEFAULT FALSE,
                started_at TIMESTAMPTZ,
                finished_at TIMESTAMPTZ,
                last_heartbeat_at TIMESTAMPTZ,
                error VARCHAR(500),
                state_log JSONB DEFAULT '[]'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_plot_runs_plot_id ON plot_runs(plot_id)"))

    # ── run_steps ──
    if not _table_exists(conn, "run_steps"):
        conn.execute(text("""
            CREATE TABLE run_steps (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                run_id UUID NOT NULL REFERENCES plot_runs(id) ON DELETE CASCADE,
                task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                artifact_type VARCHAR(100) NOT NULL,
                artifact_title VARCHAR(255) NOT NULL,
                agent_role VARCHAR(200),
                agent_instructions TEXT,
                status VARCHAR(20) DEFAULT 'pending',
                depends_on_step_ids JSONB DEFAULT '[]'::jsonb,
                artifact_id UUID REFERENCES artifacts(id) ON DELETE SET NULL,
                generation_job_id UUID REFERENCES generation_jobs(id) ON DELETE SET NULL,
                review_status VARCHAR(20),
                review_feedback TEXT,
                reviewed_at TIMESTAMPTZ,
                reviewed_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
                attempt_number INTEGER DEFAULT 1,
                max_attempts INTEGER DEFAULT 3,
                error VARCHAR(500),
                error_code VARCHAR(50),
                started_at TIMESTAMPTZ,
                finished_at TIMESTAMPTZ,
                context_snapshot_length INTEGER DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_run_steps_exec_status ON run_steps(run_id, status)"))
        conn.execute(text("CREATE INDEX ix_run_steps_task_id ON run_steps(task_id)"))
        conn.execute(text("CREATE INDEX ix_run_steps_artifact_id ON run_steps(artifact_id)"))


def downgrade() -> None:
    conn = op.get_bind()
    for table in ("run_steps", "plot_runs"):
        if _table_exists(conn, table):
            op.drop_table(table)
