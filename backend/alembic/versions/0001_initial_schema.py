"""Initial schema — create all tables from current models.

Revision ID: 0001_initial
Revises:
Create Date: 2026-02-20 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
from app.models.base import Base

# revision identifiers, used by Alembic.
revision: str = '0001_initial'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    Base.metadata.create_all(op.get_bind())


def downgrade() -> None:
    Base.metadata.drop_all(op.get_bind())
