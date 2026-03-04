"""Add credit system tables and bootstrap existing users.

Revision ID: 0021
Revises: 0020
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect, text
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

FREE_TIER_CREDITS = 5_000
CREDITS_PER_CENT = 10


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def _index_exists(conn, name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_indexes WHERE indexname = :name"
    ), {"name": name})
    return result.scalar() is not None


def upgrade() -> None:
    conn = op.get_bind()

    # ── user_credit_accounts ────────────────────────────
    if not _table_exists(conn, "user_credit_accounts"):
        op.create_table(
            "user_credit_accounts",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False),
            sa.Column("credit_balance", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_credits_granted", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("total_credits_consumed", sa.BigInteger, nullable=False, server_default="0"),
            sa.Column("plan_tier", sa.String(20), nullable=False, server_default="free"),
            sa.Column("monthly_allowance", sa.Integer, nullable=False, server_default="0"),
            sa.Column("cycle_credits_used", sa.Integer, nullable=False, server_default="0"),
            sa.Column("cycle_reset_at", sa.DateTime, nullable=True),
            sa.Column("stripe_customer_id", sa.String(255), nullable=True),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_user_credit_accounts_user_id", "user_credit_accounts", ["user_id"], unique=True)
        op.create_index("ix_user_credit_accounts_stripe_customer_id", "user_credit_accounts", ["stripe_customer_id"], unique=False)

    # Add stripe_customer_id index if table already existed without it
    if not _index_exists(conn, "ix_user_credit_accounts_stripe_customer_id"):
        op.create_index("ix_user_credit_accounts_stripe_customer_id", "user_credit_accounts", ["stripe_customer_id"], unique=False)

    # ── credit_transactions ─────────────────────────────
    if not _table_exists(conn, "credit_transactions"):
        op.create_table(
            "credit_transactions",
            sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
            sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("amount", sa.Integer, nullable=False),
            sa.Column("balance_after", sa.BigInteger, nullable=False),
            sa.Column("transaction_type", sa.String(30), nullable=False),
            sa.Column("description", sa.String(255), nullable=False),
            sa.Column("llm_usage_id", UUID(as_uuid=True), sa.ForeignKey("llm_usage.id", ondelete="SET NULL"), nullable=True),
            sa.Column("plot_id", UUID(as_uuid=True), sa.ForeignKey("plots.id", ondelete="SET NULL"), nullable=True),
            sa.Column("vendor", sa.String(50), nullable=True),
            sa.Column("extra_data", JSONB, nullable=False, server_default="{}"),
            sa.Column("created_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime, nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_credit_transactions_user_id", "credit_transactions", ["user_id"])
        op.create_index("ix_credit_transactions_user_created", "credit_transactions", ["user_id", "created_at"])
        op.create_index(
            "ix_credit_transactions_llm_usage_unique",
            "credit_transactions",
            ["llm_usage_id"],
            unique=True,
            postgresql_where=text("transaction_type = 'usage' AND llm_usage_id IS NOT NULL"),
        )

    # Unique partial index for Stripe grant dedup — prevents double-granting
    # even under concurrent webhook delivery.
    if not _index_exists(conn, "ix_credit_transactions_stripe_session_unique"):
        op.execute(text("""
            CREATE UNIQUE INDEX ix_credit_transactions_stripe_session_unique
            ON credit_transactions ((extra_data->>'stripe_session_id'))
            WHERE transaction_type = 'grant_purchase'
              AND extra_data->>'stripe_session_id' IS NOT NULL
        """))

    # ── Bootstrap existing users ────────────────────────
    # For each user that has a token account but no credit account, create one.
    # consumed is capped at free_tier so the invariant granted - consumed = balance holds.
    conn.execute(text("""
        INSERT INTO user_credit_accounts (id, user_id, credit_balance, total_credits_granted, total_credits_consumed, plan_tier, monthly_allowance, cycle_credits_used, created_at, updated_at)
        SELECT
            gen_random_uuid(),
            u.id,
            GREATEST(0, :free_tier - LEAST(:free_tier, COALESCE(ta.total_cost_cents, 0) * :cpc)),
            :free_tier,
            LEAST(:free_tier, COALESCE(ta.total_cost_cents, 0) * :cpc),
            'free',
            0,
            0,
            NOW(),
            NOW()
        FROM users u
        LEFT JOIN user_token_accounts ta ON ta.user_id = u.id
        WHERE u.id NOT IN (SELECT user_id FROM user_credit_accounts)
    """), {
        "free_tier": FREE_TIER_CREDITS,
        "cpc": CREDITS_PER_CENT,
    })

    # Insert grant_free transaction for bootstrapped users.
    # balance_after uses the actual credit_balance from the account (not free_tier)
    # so the ledger stays consistent for users who already consumed tokens.
    conn.execute(text("""
        INSERT INTO credit_transactions (id, user_id, amount, balance_after, transaction_type, description, created_at, updated_at)
        SELECT
            gen_random_uuid(),
            ca.user_id,
            :free_tier,
            ca.credit_balance,
            'grant_free',
            'Free tier credits (migration bootstrap)',
            NOW(),
            NOW()
        FROM user_credit_accounts ca
        WHERE ca.user_id NOT IN (SELECT user_id FROM credit_transactions WHERE transaction_type = 'grant_free')
    """), {
        "free_tier": FREE_TIER_CREDITS,
    })


def downgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "credit_transactions"):
        op.drop_table("credit_transactions")
    if _table_exists(conn, "user_credit_accounts"):
        op.drop_table("user_credit_accounts")
