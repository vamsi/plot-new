"""Convert all timestamp columns to timestamptz (timestamp with time zone).

Existing naive values are treated as UTC by PostgreSQL during conversion.

WARNING: ALTER COLUMN TYPE requires ACCESS EXCLUSIVE lock per table.
On large production databases this migration may cause downtime.
Consider running during a maintenance window.

Revision ID: 0024
Revises: 0023
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import text

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

# Every (table, column) that is currently 'timestamp without time zone'.
# Excludes columns already using timestamptz (notifications.*, tasks.trashed_at).
COLUMNS = [
    ("agent_memories", "created_at"),
    ("agent_memories", "updated_at"),
    ("artifact_versions", "created_at"),
    ("artifact_versions", "updated_at"),
    ("artifacts", "created_at"),
    ("artifacts", "generation_started_at"),
    ("artifacts", "updated_at"),
    ("assets", "created_at"),
    ("assets", "updated_at"),
    ("credit_transactions", "created_at"),
    ("credit_transactions", "updated_at"),
    ("domain_events", "created_at"),
    ("domain_events", "updated_at"),
    ("generation_jobs", "created_at"),
    ("generation_jobs", "finished_at"),
    ("generation_jobs", "last_heartbeat_at"),
    ("generation_jobs", "started_at"),
    ("generation_jobs", "updated_at"),
    ("integration_instances", "created_at"),
    ("integration_instances", "last_triggered_at"),
    ("integration_instances", "updated_at"),
    ("integration_providers", "created_at"),
    ("integration_providers", "updated_at"),
    ("llm_prompt_templates", "created_at"),
    ("llm_prompt_templates", "updated_at"),
    ("llm_usage", "created_at"),
    ("llm_usage", "updated_at"),
    ("messages", "created_at"),
    ("messages", "updated_at"),
    ("multi_select_values", "created_at"),
    ("multi_select_values", "updated_at"),
    ("plot_collaborators", "created_at"),
    ("plot_collaborators", "updated_at"),
    ("plot_shares", "created_at"),
    ("plot_shares", "updated_at"),
    ("plots", "created_at"),
    ("plots", "preview_expires_at"),
    ("plots", "updated_at"),
    ("property_definitions", "created_at"),
    ("property_definitions", "updated_at"),
    ("property_values", "created_at"),
    ("property_values", "updated_at"),
    ("select_options", "created_at"),
    ("select_options", "updated_at"),
    ("task_activities", "created_at"),
    ("task_activities", "updated_at"),
    ("task_dependencies", "created_at"),
    ("task_dependencies", "updated_at"),
    ("tasks", "created_at"),
    ("tasks", "updated_at"),
    ("threads", "created_at"),
    ("threads", "updated_at"),
    ("user_credit_accounts", "created_at"),
    ("user_credit_accounts", "cycle_reset_at"),
    ("user_credit_accounts", "updated_at"),
    ("user_token_accounts", "created_at"),
    ("user_token_accounts", "updated_at"),
    ("users", "created_at"),
    ("users", "updated_at"),
    ("webhook_deliveries", "created_at"),
    ("webhook_deliveries", "next_retry_at"),
    ("webhook_deliveries", "updated_at"),
]


def upgrade() -> None:
    conn = op.get_bind()
    for table, column in COLUMNS:
        # Check current type — skip if already timestamptz or table/column doesn't exist
        result = conn.execute(text(
            "SELECT data_type FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = :table AND column_name = :column"
        ), {"table": table, "column": column})
        row = result.first()
        if not row or row[0] == "timestamp with time zone":
            continue
        op.alter_column(
            table, column,
            type_=sa.DateTime(timezone=True),
            postgresql_using=f"{column} AT TIME ZONE 'UTC'",
        )


def downgrade() -> None:
    conn = op.get_bind()
    for table, column in COLUMNS:
        result = conn.execute(text(
            "SELECT data_type FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = :table AND column_name = :column"
        ), {"table": table, "column": column})
        row = result.first()
        if not row or row[0] == "timestamp without time zone":
            continue
        op.alter_column(
            table, column,
            type_=sa.DateTime(timezone=False),
            postgresql_using=f"{column} AT TIME ZONE 'UTC'",
        )
