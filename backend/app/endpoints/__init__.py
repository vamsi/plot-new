"""API endpoints package."""
from fastapi import APIRouter

from app.endpoints import (
    auth,
    users,
    plots,
    phases,
    tasks,
    threads,
    attachments,
    collaborators,
    properties,
    public,
    usage,
    integrations,
)
from app.ai import endpoints as ai
from app.ai import preview as ai_preview

router = APIRouter()

# =============================================================================
# PUBLIC ROUTES (no auth required)
# =============================================================================
router.include_router(auth.router, prefix="/auth", tags=["auth"])
router.include_router(users.router, prefix="/users", tags=["users"])
router.include_router(public.router, prefix="/public", tags=["public"])

# =============================================================================
# PLOT-SCOPED ROUTES (plot-first architecture)
# =============================================================================

router.include_router(plots.router, tags=["plots"])
router.include_router(phases.router, tags=["phases"])
router.include_router(properties.router, tags=["properties"])
router.include_router(tasks.router, tags=["tasks"])
router.include_router(threads.router, tags=["threads"])
router.include_router(attachments.router, tags=["attachments"])
router.include_router(collaborators.router, tags=["collaborators"])
router.include_router(usage.router, tags=["usage"])
router.include_router(integrations.router, tags=["integrations"])
router.include_router(ai.router, tags=["ai"])
router.include_router(ai_preview.router, tags=["ai-preview"])
