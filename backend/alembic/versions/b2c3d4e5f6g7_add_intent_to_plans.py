"""Add intent column to plans

Revision ID: b2c3d4e5f6g7
Revises: a1b2c3d4e5f6
Create Date: 2026-02-09 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b2c3d4e5f6g7'
down_revision: Union[str, None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('plans', sa.Column('intent', sa.String(20), nullable=True))
    op.create_index('ix_plans_intent', 'plans', ['intent'])


def downgrade() -> None:
    op.drop_index('ix_plans_intent', 'plans')
    op.drop_column('plans', 'intent')
