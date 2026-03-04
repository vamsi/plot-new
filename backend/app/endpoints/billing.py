"""Billing endpoints — credit packs, Stripe checkout, webhooks."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.core.auth_context import AuthContext, require_auth
from app.ai.pricing import CREDIT_PACKS
from app.services.stripe_billing import (
    create_or_get_customer,
    create_checkout_session,
    handle_checkout_completed,
    get_pack_by_id,
)

logger = logging.getLogger("app.endpoints.billing")

router = APIRouter()


# =============================================================================
# SCHEMAS
# =============================================================================

class CheckoutRequest(BaseModel):
    pack_id: str = Field(..., description="Credit pack ID: starter, pro, or team")
    success_url: str = Field(..., description="URL to redirect after successful payment")
    cancel_url: str = Field(..., description="URL to redirect after cancelled payment")


# =============================================================================
# ENDPOINTS
# =============================================================================

# Public pricing — no auth required (intentional: allows unauthenticated pricing page)
@router.get("/billing/plans")
async def get_plans():
    """Get available credit packs with prices."""
    return {"plans": CREDIT_PACKS}


@router.post("/billing/checkout")
async def create_checkout(
    data: CheckoutRequest,
    auth: AuthContext = Depends(require_auth),
):
    """Create a Stripe checkout session and return the redirect URL."""
    pack = get_pack_by_id(data.pack_id)
    if not pack:
        raise HTTPException(status_code=400, detail="Invalid credit pack ID")

    try:
        customer_id = await create_or_get_customer(auth.db, auth.user)
        url = await create_checkout_session(
            customer_id=customer_id,
            pack_id=data.pack_id,
            success_url=data.success_url,
            cancel_url=data.cancel_url,
        )
        await auth.db.commit()
        return {"url": url}
    except (ValueError, HTTPException):
        raise
    except Exception as e:
        logger.error("Stripe checkout error: %s", e, exc_info=True)
        raise HTTPException(status_code=502, detail="Failed to create checkout session")


@router.post("/billing/webhook")
async def stripe_webhook(request: Request):
    """Handle Stripe webhook events (unauthenticated, signature-verified)."""
    from app.core.database import async_session_maker
    from app.core.config import settings

    body = await request.body()
    sig = request.headers.get("stripe-signature", "")

    webhook_secret = settings.STRIPE_WEBHOOK_SECRET
    if not webhook_secret:
        raise HTTPException(status_code=500, detail="Stripe webhook secret not configured")

    try:
        import stripe
        event = stripe.Webhook.construct_event(body, sig, webhook_secret)
    except ValueError:
        logger.warning("Stripe webhook: invalid payload")
        raise HTTPException(status_code=400, detail="Invalid payload")
    except Exception as e:
        # stripe.SignatureVerificationError (v5+) or stripe.error.SignatureVerificationError (v4)
        if "SignatureVerification" in type(e).__name__:
            logger.warning("Stripe webhook signature verification failed: %s", e)
            raise HTTPException(status_code=400, detail="Invalid webhook signature")
        raise

    if event["type"] == "checkout.session.completed":
        async with async_session_maker() as db:
            await handle_checkout_completed(db, event["data"]["object"])

    return {"received": True}
