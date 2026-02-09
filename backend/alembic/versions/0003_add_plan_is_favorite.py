"""Add plan is_favorite column.

Revision ID: 0003_plan_favorite
Revises: 0002_done_lifecycle
Create Date: 2026-02-09 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0003_plan_favorite'
down_revision: Union[str, None] = '0002_done_lifecycle'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('plans', sa.Column('is_favorite', sa.Boolean(), nullable=False, server_default=sa.text('false')))


def downgrade() -> None:
    op.drop_column('plans', 'is_favorite')
