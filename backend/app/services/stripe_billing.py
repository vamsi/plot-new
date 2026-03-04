"""Stripe billing service — checkout sessions and webhook handling."""

from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.pricing import CREDIT_PACKS
from app.services.credits import grant_credits, get_or_create_account
from app.models.user.credit_account import UserCreditAccount

if TYPE_CHECKING:
    from app.models.user.user import User

logger = logging.getLogger("app.services.stripe_billing")

# Lazy-loaded stripe module (only imported when needed)
_stripe = None


def _get_stripe():
    global _stripe
    if _stripe is None:
        import stripe
        from app.core.config import settings
        stripe.api_key = settings.STRIPE_SECRET_KEY
        _stripe = stripe
    return _stripe


def get_pack_by_id(pack_id: str) -> dict | None:
    """Look up a credit pack by its ID."""
    for pack in CREDIT_PACKS:
        if pack["id"] == pack_id:
            return pack
    return None


async def create_or_get_customer(db: AsyncSession, user: "User") -> str:
    """Get or create a Stripe customer for the user."""
    account = await get_or_create_account(db, user.id)
    if account.stripe_customer_id:
        return account.stripe_customer_id

    stripe = _get_stripe()
    customer = await asyncio.to_thread(
        stripe.Customer.create,
        email=user.email,
        metadata={"user_id": str(user.id)},
    )
    account.stripe_customer_id = customer.id
    await db.flush()
    return customer.id


async def create_checkout_session(
    customer_id: str,
    pack_id: str,
    success_url: str,
    cancel_url: str,
) -> str:
    """Create a Stripe Checkout session and return the URL."""
    pack = get_pack_by_id(pack_id)
    if not pack:
        raise ValueError(f"Unknown credit pack: {pack_id}")

    stripe = _get_stripe()
    session = await asyncio.to_thread(
        stripe.checkout.Session.create,
        customer=customer_id,
        mode="payment",
        line_items=[{
            "price_data": {
                "currency": "usd",
                "unit_amount": pack["price_cents"],
                "product_data": {
                    "name": pack["label"],
                    "description": f"{pack['credits']:,} credits for Plot AI",
                },
            },
            "quantity": 1,
        }],
        metadata={
            "credit_pack_id": pack_id,
            "credits": str(pack["credits"]),
        },
        success_url=success_url,
        cancel_url=cancel_url,
    )
    return session.url


async def handle_checkout_completed(db: AsyncSession, session: dict) -> None:
    """Process a completed Stripe checkout — grant credits to the user.

    Idempotent: the unique partial index on
    ``(extra_data->>'stripe_session_id') WHERE transaction_type = 'grant_purchase'``
    prevents double-granting even under concurrent webhook delivery.
    ``grant_credits`` catches the resulting IntegrityError and returns None.
    """
    metadata = session.get("metadata", {})
    credits = int(metadata.get("credits", 0))
    pack_id = metadata.get("credit_pack_id", "unknown")
    stripe_session_id = session.get("id")

    customer_id = session.get("customer")
    if not customer_id or credits <= 0:
        logger.warning("Checkout completed but missing customer or credits: %s", stripe_session_id)
        return

    # Find user by stripe_customer_id
    result = await db.execute(
        select(UserCreditAccount).where(UserCreditAccount.stripe_customer_id == customer_id)
    )
    account = result.scalar_one_or_none()
    if not account:
        logger.error("No credit account found for Stripe customer %s", customer_id)
        return

    txn = await grant_credits(
        db,
        user_id=account.user_id,
        amount=credits,
        description=f"Purchased {pack_id} pack ({credits:,} credits)",
        transaction_type="grant_purchase",
        stripe_session_id=stripe_session_id,
    )
    if txn is None:
        logger.info("Duplicate webhook for session %s, skipping", stripe_session_id)
        return

    await db.commit()
    logger.info("Granted %d credits to user %s via Stripe checkout", credits, account.user_id)
