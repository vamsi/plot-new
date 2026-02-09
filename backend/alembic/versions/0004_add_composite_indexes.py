"""Add composite indexes for common query patterns.

Revision ID: 0004_composite_indexes
Revises: 0003_plan_favorite
Create Date: 2026-02-09 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0004_composite_indexes'
down_revision: Union[str, None] = '0003_plan_favorite'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index('ix_plans_workspace_lifecycle', 'plans', ['workspace_id', 'lifecycle'])
    op.create_index('ix_plans_workspace_favorite', 'plans', ['workspace_id', 'is_favorite'])


def downgrade() -> None:
    op.drop_index('ix_plans_workspace_favorite', table_name='plans')
    op.drop_index('ix_plans_workspace_lifecycle', table_name='plans')
