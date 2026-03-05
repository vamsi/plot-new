"""User credit account model for balance tracking."""
from sqlalchemy import Column, BigInteger, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type


class UserCreditAccount(BaseModel):
    """Cached credit balance per user. One-to-one with User.

    The balance is a materialized cache of the credit_transactions ledger.
    It can be rebuilt from ``SELECT SUM(amount) FROM credit_transactions WHERE user_id = X``.
    """

    __tablename__ = "user_credit_accounts"

    user_id = Column(
        uuid_fk_type,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )

    credit_balance = Column(BigInteger, default=0, nullable=False)
    total_credits_granted = Column(BigInteger, default=0, nullable=False)
    total_credits_consumed = Column(BigInteger, default=0, nullable=False)

    plan_tier = Column(String(20), default="free", nullable=False)
    monthly_allowance = Column(Integer, default=0, nullable=False)
    cycle_credits_used = Column(Integer, default=0, nullable=False)
    cycle_reset_at = Column(DateTime(timezone=True), nullable=True)

    stripe_customer_id = Column(String(255), nullable=True, index=True)

    user = relationship("User", backref="credit_account", uselist=False)
