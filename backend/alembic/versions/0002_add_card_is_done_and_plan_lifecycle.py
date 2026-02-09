"""Add card is_done and plan lifecycle columns.

Revision ID: 0002_done_lifecycle
Revises: 0001_initial
Create Date: 2026-02-09 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0002_done_lifecycle'
down_revision: Union[str, None] = '0001_initial'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add is_done to cards
    op.add_column('cards', sa.Column('is_done', sa.Boolean(), nullable=False, server_default=sa.text('false')))
    op.create_index('ix_cards_is_done', 'cards', ['is_done'])

    # Add lifecycle to plans
    op.add_column('plans', sa.Column('lifecycle', sa.String(20), nullable=False, server_default=sa.text("'active'")))
    op.create_index('ix_plans_lifecycle', 'plans', ['lifecycle'])

    # Data migration: set is_done = True for existing cards where status = 'DONE'
    op.execute("UPDATE cards SET is_done = true WHERE status = 'done'")


def downgrade() -> None:
    op.drop_index('ix_plans_lifecycle', table_name='plans')
    op.drop_column('plans', 'lifecycle')
    op.drop_index('ix_cards_is_done', table_name='cards')
    op.drop_column('cards', 'is_done')
