"""Drop dead columns from tasks, plots, and phases."""
from alembic import op
from sqlalchemy import inspect

revision = "0002"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]


def upgrade() -> None:
    conn = op.get_bind()

    # Task drops
    for col in ("budget", "actual_cost", "tags", "slate", "start_day", "end_day"):
        if _column_exists(conn, "tasks", col):
            op.drop_column("tasks", col)

    # Plot drops
    for col in ("total_budget", "currency"):
        if _column_exists(conn, "plots", col):
            op.drop_column("plots", col)

    # Phase drops
    for col in (
        "phase_type", "start_date", "end_date", "duration_days",
        "budget", "currency", "location", "location_lat", "location_lng",
        "recurrence", "time_of_day", "skill_level", "learning_outcomes",
    ):
        if _column_exists(conn, "phases", col):
            op.drop_column("phases", col)


def downgrade() -> None:
    # Destructive migration - no downgrade
    pass
