"""Add slate column to cards

Revision ID: a1b2c3d4e5f6
Revises: 9c286061d8a9
Create Date: 2026-02-06 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '9c286061d8a9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('cards', sa.Column('slate', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('cards', 'slate')
