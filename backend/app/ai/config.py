"""
AI Configuration
================
Centralized constants for the AI pipeline. All magic numbers live here.
"""

from datetime import date


# =============================================================================
# COMPLEXITY → TASK/GROUP TARGETS
# =============================================================================

COMPLEXITY_TARGETS: dict[str, tuple[int, int]] = {
    # complexity → (default_task_count, default_group_count)
    "simple": (8, 3),
    "medium": (20, 4),
    "complex": (45, 6),
    "massive": (80, 8),
}

# Shapes that force a specific group_target
SHAPE_GROUP_OVERRIDES: dict[str, int] = {
    "checklist": 1,
    "document": 1,
}


def get_group_target(output_shape: str, group_target: int) -> int:
    """Apply shape-specific group target overrides."""
    return SHAPE_GROUP_OVERRIDES.get(output_shape, group_target)


# =============================================================================
# TIME HORIZON
# =============================================================================

COMPLEXITY_TIME_HORIZON: dict[str, int] = {
    # complexity → default time_horizon_days
    "simple": 30,
    "medium": 60,
    "complex": 120,
    "massive": 180,
}


def compute_time_horizon(
    complexity: str,
    target_date: str | None = None,
) -> int:
    """Compute time_horizon_days, preferring target_date if provided."""
    if target_date:
        try:
            target = date.fromisoformat(target_date)
            delta = (target - date.today()).days
            if delta > 0:
                return delta
        except (ValueError, TypeError):
            pass
    return COMPLEXITY_TIME_HORIZON.get(complexity, 60)


# =============================================================================
# OPTION COLORS (used for grouping property options)
# =============================================================================

OPTION_COLORS: list[str] = [
    "#3B82F6", "#8B5CF6", "#EC4899", "#14B8A6", "#F59E0B",
    "#EF4444", "#6366F1", "#10B981", "#F97316", "#06B6D4",
]

OPTION_COLORS_STR = ", ".join(OPTION_COLORS)


# =============================================================================
# SCHEDULING
# =============================================================================

HOURS_PER_WORKDAY = 6.0


# =============================================================================
# TEMPERATURE POLICY
# =============================================================================
# Semantic temperature constants for LLM calls.
# Lower = more deterministic, higher = more creative.

TEMP_CLASSIFICATION = 0.3   # Router, Surgeon classify/identify, thread title
TEMP_MODIFICATION = 0.4     # Surgeon update, combined router+phases
TEMP_DETAILS = 0.5          # Enricher — balanced detail generation
TEMP_STRUCTURE = 0.6        # Architect, Planner, Phase proposer, Task skeletons, Artifact
TEMP_CREATIVE = 0.7         # Chat, retries (bumped from base to encourage diversity)


# =============================================================================
# ENRICHER
# =============================================================================

# Batch size for EnricherAgent when called standalone (engine.py non-streaming path)
ENRICHER_BATCH_SIZE = 3

# Batch size for streaming pipeline (generation.py) — larger batches since
# tasks are generated per-phase and arrive in bigger groups
ENRICHER_BATCH_SIZE_STREAMING = 10

# Max concurrent enrichment API calls (Anthropic rate limit friendly)
ENRICHER_MAX_CONCURRENT = 8

# Max concurrent group skeleton generations in streaming pipeline.
# With fast model, we can afford higher parallelism.
SKELETON_MAX_CONCURRENT = 6

# Default estimate_hours for fallback tasks (when enrichment fails)
FALLBACK_ESTIMATE_HOURS: dict[str, float] = {
    "simple": 2.0,
    "medium": 4.0,
    "complex": 6.0,
    "massive": 8.0,
}


# =============================================================================
# TOKEN BUDGETS
# =============================================================================

# Lightweight classification/style tasks
MAX_TOKENS_ROUTER = 768
MAX_TOKENS_INTENT_ROUTER = 256
MAX_TOKENS_ROUTER_WITH_ORG = 2048
MAX_TOKENS_ORG_PROPOSAL = 1536
MAX_TOKENS_SKELETON_GROUP = 2048

# Planning / update tasks
MAX_TOKENS_ARCHITECT = 4096
MAX_TOKENS_PLANNER = 16384
MAX_TOKENS_SURGEON = 6144

# Detail generation tasks
MAX_TOKENS_ENRICHER_MIN = 2048
MAX_TOKENS_ENRICHER_PER_TASK = 768
MAX_TOKENS_ENRICHER_MAX = 8192

# Assistant + analysis tasks
MAX_TOKENS_CHAT = 2048
MAX_TOKENS_PROGRESS = 3072
MAX_TOKENS_RESEARCH = 3072
MAX_TOKENS_REVIEW = 3072
MAX_TOKENS_COMMUNICATION = 3072
MAX_TOKENS_ARTIFACT = 6144


# =============================================================================
# CONTEXT COMPACTION
# =============================================================================

# Hard cap for how many tasks are serialized into prompt context blocks.
MAX_CONTEXT_TASKS = 80
