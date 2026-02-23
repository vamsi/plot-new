"""User token account model for cumulative usage tracking."""
from sqlalchemy import Column, BigInteger, Integer, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class UserTokenAccount(BaseModel):
    """Cumulative token usage counters per user. One-to-one with User."""

    __tablename__ = "user_token_accounts"

    user_id = Column(
        uuid_fk_type,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )

    total_input_tokens = Column(BigInteger, default=0, nullable=False)
    total_output_tokens = Column(BigInteger, default=0, nullable=False)
    total_tokens = Column(BigInteger, default=0, nullable=False)
    total_cost_cents = Column(BigInteger, default=0, nullable=False)
    total_requests = Column(Integer, default=0, nullable=False)

    user = relationship("User", backref="token_account", uselist=False)
