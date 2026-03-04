"""Credit transaction ledger model — immutable append-only."""
from sqlalchemy import Column, BigInteger, Integer, String, ForeignKey, Index, text
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class CreditTransaction(BaseModel):
    """Immutable ledger entry for credit changes.

    Each row records a single credit grant or debit.
    Positive ``amount`` = grant, negative = debit.
    ``balance_after`` is a snapshot for audit trails.
    """

    __tablename__ = "credit_transactions"

    user_id = Column(
        uuid_fk_type,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    amount = Column(Integer, nullable=False)
    balance_after = Column(BigInteger, nullable=False)

    transaction_type = Column(
        String(30), nullable=False
    )  # usage, grant_free, grant_purchase, refund, cycle_reset

    description = Column(String(255), nullable=False)

    llm_usage_id = Column(
        uuid_fk_type,
        ForeignKey("llm_usage.id", ondelete="SET NULL"),
        nullable=True,
    )

    plot_id = Column(
        uuid_fk_type,
        ForeignKey("plots.id", ondelete="SET NULL"),
        nullable=True,
    )

    vendor = Column(String(50), nullable=True)
    extra_data = Column(json_type, default=dict, nullable=False)

    user = relationship("User", backref="credit_transactions")

    __table_args__ = (
        Index("ix_credit_transactions_user_created", "user_id", "created_at"),
        Index(
            "ix_credit_transactions_llm_usage_unique",
            "llm_usage_id",
            unique=True,
            postgresql_where=text("transaction_type = 'usage' AND llm_usage_id IS NOT NULL"),
        ),
        Index(
            "ix_credit_transactions_stripe_session_unique",
            text("(extra_data->>'stripe_session_id')"),
            unique=True,
            postgresql_where=text(
                "transaction_type = 'grant_purchase' "
                "AND extra_data->>'stripe_session_id' IS NOT NULL"
            ),
        ),
    )
