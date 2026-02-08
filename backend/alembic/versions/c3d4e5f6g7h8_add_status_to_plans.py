"""Add status column to plans

Revision ID: c3d4e5f6g7h8
Revises: b2c3d4e5f6g7
Create Date: 2026-02-09 00:00:01.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c3d4e5f6g7h8'
down_revision: Union[str, None] = 'b2c3d4e5f6g7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('plans', sa.Column('status', sa.String(20), nullable=False, server_default='active'))
    op.create_index('ix_plans_status', 'plans', ['status'])


def downgrade() -> None:
    op.drop_index('ix_plans_status', 'plans')
    op.drop_column('plans', 'status')
