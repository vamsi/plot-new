"""API endpoints package."""
from fastapi import APIRouter

from app.endpoints import (
    automations,
    auth,
    users,
    plots,
    tasks,
    threads,
    artifacts,
    collaborators,
    properties,
    public,
    usage,
    integrations,
    notifications,
    billing,
    generation_jobs,
    comments,
    spaces,
    runs,
)
from app.ai import endpoints as ai
from app.ai import preview as ai_preview
from app.blocks import endpoints as blocks_api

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

router.include_router(automations.router, tags=["automations"])
router.include_router(plots.router, tags=["plots"])
router.include_router(properties.router, tags=["properties"])
router.include_router(tasks.router, tags=["tasks"])
router.include_router(threads.router, tags=["threads"])
router.include_router(artifacts.router, tags=["artifacts"])
router.include_router(collaborators.router, tags=["collaborators"])
router.include_router(usage.router, tags=["usage"])
router.include_router(integrations.router, tags=["integrations"])
router.include_router(notifications.router, tags=["notifications"])
router.include_router(billing.router, tags=["billing"])
router.include_router(generation_jobs.router, tags=["generation-jobs"])
router.include_router(comments.router, tags=["comments"])
router.include_router(spaces.router, tags=["spaces"])
router.include_router(runs.router, tags=["runs"])
router.include_router(ai.router, tags=["ai"])
router.include_router(ai_preview.router, tags=["ai-preview"])
router.include_router(blocks_api.router, tags=["blocks"])
