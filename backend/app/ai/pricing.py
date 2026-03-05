"""LLM pricing data and cost calculation helpers."""

from __future__ import annotations

import math
from typing import TypedDict

# Pricing in cents per 1 million tokens
MODEL_PRICING: dict[str, dict[str, int]] = {
    "claude-sonnet-4-5-20250929": {"input": 300, "output": 1500},
    "claude-3-5-haiku-20241022": {"input": 100, "output": 500},
}

# Fallback pricing for any model not in MODEL_PRICING.
# Ensures unknown/third-party models (e.g. Kimi, Llama, Mistral via OpenAI-compat)
# still get costed and debit credits instead of silently billing 0.
FALLBACK_PRICING: dict[str, int] = {"input": 200, "output": 800}

# ── Credit conversion ──────────────────────────────────
CREDITS_PER_CENT: int = 10          # 1 cent of compute = 10 credits
FREE_TIER_CREDITS: int = 5_000      # granted on signup

# ── Estimated credits per operation (for pre-auth checks) ──
OPERATION_COST_ESTIMATES: dict[str, int] = {
    "plot_generation":    150,
    "chat":                20,
    "artifact":            30,
    "plot_update":         50,
    "plot_chat":           30,
    "research_task":       30,
    "review_artifact":     20,
    "communication":       20,
    "progress_insights":   20,
    "executive_summary":   20,
    "thread_title":         5,
    "ai_property_fill":    10,
}


# ── Credit packs (Stripe) ──────────────────────────────
class CreditPack(TypedDict):
    id: str
    credits: int
    price_cents: int
    label: str


CREDIT_PACKS: list[CreditPack] = [
    {"id": "starter",  "credits": 5_000,   "price_cents": 500,   "label": "5,000 credits"},
    {"id": "pro",      "credits": 25_000,  "price_cents": 2_000, "label": "25,000 credits"},
    {"id": "team",     "credits": 100_000, "price_cents": 5_000, "label": "100,000 credits"},
]


def compute_cost_cents(model: str, input_tokens: int, output_tokens: int) -> int:
    """Compute cost in cents for a single model call.

    Uses FALLBACK_PRICING for models not in MODEL_PRICING so unknown/third-party
    models still get billed. Uses math.ceil so even tiny calls are billed at
    minimum 1 cent, preventing round-to-zero that silently skips credit debits.
    """
    pricing = MODEL_PRICING.get(model, FALLBACK_PRICING)
    input_cost = input_tokens * pricing["input"] / 1_000_000
    output_cost = output_tokens * pricing["output"] / 1_000_000
    total = input_cost + output_cost
    if total <= 0:
        return 0
    return max(1, math.ceil(total))


def cost_cents_to_credits(cost_cents: int) -> int:
    """Convert internal cost (cents) to user-facing credits."""
    return cost_cents * CREDITS_PER_CENT


def compute_cost_from_records(records: list) -> int:
    """Compute total cost from a list of LLMResult records (handles mixed models).

    Each record must have .model, .input_tokens, .output_tokens attributes.
    """
    total = 0.0
    for r in records:
        pricing = MODEL_PRICING.get(r.model, FALLBACK_PRICING)
        total += r.input_tokens * pricing["input"] / 1_000_000
        total += r.output_tokens * pricing["output"] / 1_000_000
    if total <= 0:
        return 0
    return max(1, math.ceil(total))
