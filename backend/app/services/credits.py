"""Credit service — core credit logic.

Four public functions, no classes. All credit mutations flow through here.
"""

from __future__ import annotations

import logging
from uuid import UUID

from sqlalchemy import select, update as sa_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.credit_account import UserCreditAccount
from app.models.user.credit_transaction import CreditTransaction
from app.ai.pricing import FREE_TIER_CREDITS, OPERATION_COST_ESTIMATES

logger = logging.getLogger("app.services.credits")


class InsufficientCreditsError(Exception):
    """Raised when a user doesn't have enough credits for an operation."""

    def __init__(self, required: int, available: int):
        self.required = required
        self.available = available
        super().__init__(f"Insufficient credits: need {required}, have {available}")


async def get_or_create_account(db: AsyncSession, user_id: UUID) -> UserCreditAccount:
    """Lazily ensure a credit account exists. Returns it.

    Uses a savepoint to handle concurrent creation safely.
    """
    result = await db.execute(
        select(UserCreditAccount).where(UserCreditAccount.user_id == user_id)
    )
    account = result.scalar_one_or_none()
    if account:
        return account

    # Race-safe creation: use a savepoint so IntegrityError doesn't kill the outer txn
    try:
        async with db.begin_nested():
            account = UserCreditAccount(
                user_id=user_id,
                credit_balance=FREE_TIER_CREDITS,
                total_credits_granted=FREE_TIER_CREDITS,
            )
            db.add(account)
            await db.flush()
            # Also record the grant transaction
            txn = CreditTransaction(
                user_id=user_id,
                amount=FREE_TIER_CREDITS,
                balance_after=FREE_TIER_CREDITS,
                transaction_type="grant_free",
                description="Free tier credits",
            )
            db.add(txn)
            await db.flush()
    except IntegrityError:
        # Concurrent insert won — re-fetch the existing row
        result = await db.execute(
            select(UserCreditAccount).where(UserCreditAccount.user_id == user_id)
        )
        account = result.scalar_one_or_none()
        if not account:
            raise RuntimeError(f"Credit account for user {user_id} vanished after conflict")

    return account


async def check_credits(db: AsyncSession, user_id: UUID, operation: str) -> UserCreditAccount:
    """Pre-flight check. Raises InsufficientCreditsError if user can't afford the operation."""
    account = await get_or_create_account(db, user_id)
    estimated = OPERATION_COST_ESTIMATES.get(operation, 20)
    if account.credit_balance <= 0:
        raise InsufficientCreditsError(required=estimated, available=account.credit_balance)
    return account


async def debit_credits(
    db: AsyncSession,
    *,
    user_id: UUID,
    amount: int,
    description: str,
    transaction_type: str = "usage",
    llm_usage_id: UUID | None = None,
    plot_id: UUID | None = None,
    vendor: str | None = None,
) -> CreditTransaction | None:
    """Atomically decrement balance and record transaction.

    Both the UPDATE and INSERT happen inside a single savepoint so they are
    all-or-nothing. If the INSERT hits a duplicate ``llm_usage_id``, the
    savepoint rolls back the UPDATE too — no phantom debit.

    Balance is floored at 0 via GREATEST — any overrun is absorbed.

    Returns the transaction, or None if deduplicated or zero-amount.
    """
    if amount <= 0:
        logger.debug("Skipping zero-amount debit for user %s", user_id)
        return None

    await get_or_create_account(db, user_id)

    try:
        async with db.begin_nested():
            # Atomic balance decrement + consumed increment.
            # The WHERE credit_balance > 0 guard prevents debits when already at 0.
            # GREATEST(0, ...) floors the balance so a single large debit can't
            # push it arbitrarily negative (the overrun is absorbed).
            from sqlalchemy import func as sa_func

            result = await db.execute(
                sa_update(UserCreditAccount)
                .where(
                    UserCreditAccount.user_id == user_id,
                    UserCreditAccount.credit_balance > 0,
                )
                .values(
                    credit_balance=sa_func.greatest(
                        0, UserCreditAccount.credit_balance - amount
                    ),
                    total_credits_consumed=UserCreditAccount.total_credits_consumed + amount,
                )
                .returning(UserCreditAccount.credit_balance)
            )
            row = result.scalar_one_or_none()
            if row is None:
                # Balance hit 0 between check_credits and now — skip debit
                logger.info(
                    "Skipping debit for user %s: balance already 0 (race)", user_id
                )
                return None
            new_balance = row

            txn = CreditTransaction(
                user_id=user_id,
                amount=-amount,
                balance_after=new_balance,
                transaction_type=transaction_type,
                description=description,
                llm_usage_id=llm_usage_id,
                plot_id=plot_id,
                vendor=vendor,
            )
            db.add(txn)
            await db.flush()
    except IntegrityError:
        # Duplicate llm_usage_id — savepoint rolled back both UPDATE and INSERT
        logger.info("Duplicate credit debit for llm_usage_id=%s, skipping", llm_usage_id)
        return None

    return txn


async def grant_credits(
    db: AsyncSession,
    *,
    user_id: UUID,
    amount: int,
    description: str,
    transaction_type: str = "grant_free",
    stripe_session_id: str | None = None,
) -> CreditTransaction | None:
    """Atomically increment balance and record transaction.

    If ``stripe_session_id`` is provided, it's stored in ``extra_data`` for
    idempotency — a duplicate grant with the same session ID is silently skipped.
    """
    # Ensure account exists
    await get_or_create_account(db, user_id)

    extra = {}
    if stripe_session_id:
        extra["stripe_session_id"] = stripe_session_id

    try:
        async with db.begin_nested():
            # Atomic balance increment
            result = await db.execute(
                sa_update(UserCreditAccount)
                .where(UserCreditAccount.user_id == user_id)
                .values(
                    credit_balance=UserCreditAccount.credit_balance + amount,
                    total_credits_granted=UserCreditAccount.total_credits_granted + amount,
                )
                .returning(UserCreditAccount.credit_balance)
            )
            new_balance = result.scalar_one()

            txn = CreditTransaction(
                user_id=user_id,
                amount=amount,
                balance_after=new_balance,
                transaction_type=transaction_type,
                description=description,
                extra_data=extra,
            )
            db.add(txn)
            await db.flush()
    except IntegrityError:
        # Duplicate grant (e.g. webhook replay) — skip
        logger.info("Duplicate grant for stripe_session_id=%s, skipping", stripe_session_id)
        return None

    return txn
