"""LLM pricing data and cost calculation helpers."""

from __future__ import annotations

# Pricing in cents per 1 million tokens
MODEL_PRICING: dict[str, dict[str, int]] = {
    "claude-sonnet-4-5-20250929": {"input": 300, "output": 1500},
    "claude-3-5-haiku-20241022": {"input": 100, "output": 500},
}


def compute_cost_cents(model: str, input_tokens: int, output_tokens: int) -> int:
    """Compute cost in cents for a single model call.

    Returns 0 if model is not in the pricing table.
    """
    pricing = MODEL_PRICING.get(model)
    if not pricing:
        return 0
    input_cost = input_tokens * pricing["input"] / 1_000_000
    output_cost = output_tokens * pricing["output"] / 1_000_000
    return round(input_cost + output_cost)


def compute_cost_from_records(records: list) -> int:
    """Compute total cost from a list of LLMResult records (handles mixed models).

    Each record must have .model, .input_tokens, .output_tokens attributes.
    """
    total = 0.0
    for r in records:
        pricing = MODEL_PRICING.get(r.model)
        if pricing:
            total += r.input_tokens * pricing["input"] / 1_000_000
            total += r.output_tokens * pricing["output"] / 1_000_000
    return round(total)
