"""Schemas package."""
from app.schemas.base import (
    BaseSchema,
    BaseResponseSchema,
    PaginationParams,
    PaginatedResponse,
)
from app.schemas.user import (
    UserCreate,
    UserUpdate,
    UserResponse,
    UserLogin,
    TokenResponse,
    TokenRefresh,
    SendCodeRequest,
    SendCodeResponse,
    VerifyCodeRequest,
    VerifyCodeResponse,
    OnboardingRequest,
    OnboardingResponse,
)
from app.schemas.workspace import (
    WorkspaceCreate,
    WorkspaceUpdate,
    WorkspaceResponse,
    WorkspaceListResponse,
)
from app.schemas.plan import (
    PlanCreate,
    PlanUpdate,
    PlanResponse,
    PlanListResponse,
    PlanGenerateRequest,
    PhaseConfig,
    RiskItem,
)
from app.schemas.card import (
    CardCreate,
    CardUpdate,
    CardResponse,
    CardListResponse,
    CardActivityResponse,
    CardDependencyUpdate,
)
from app.schemas.thread import (
    ThreadCreate,
    ThreadUpdate,
    ThreadResponse,
    MessageCreate,
    MessageResponse,
    ChatRequest,
    ChatResponse,
)
from app.schemas.artifact import (
    ArtifactCreate,
    ArtifactUpdate,
    ArtifactResponse,
    ArtifactListResponse,
    ArtifactGenerateRequest,
)

__all__ = [
    # Base
    "BaseSchema",
    "BaseResponseSchema",
    "PaginationParams",
    "PaginatedResponse",
    # User
    "UserCreate",
    "UserUpdate",
    "UserResponse",
    "UserLogin",
    "TokenResponse",
    "TokenRefresh",
    "SendCodeRequest",
    "SendCodeResponse",
    "VerifyCodeRequest",
    "VerifyCodeResponse",
    "OnboardingRequest",
    "OnboardingResponse",
    # Workspace
    "WorkspaceCreate",
    "WorkspaceUpdate",
    "WorkspaceResponse",
    "WorkspaceListResponse",
    # Plan
    "PlanCreate",
    "PlanUpdate",
    "PlanResponse",
    "PlanListResponse",
    "PlanGenerateRequest",
    "PhaseConfig",
    "RiskItem",
    # Card
    "CardCreate",
    "CardUpdate",
    "CardResponse",
    "CardListResponse",
    "CardActivityResponse",
    "CardDependencyUpdate",
    # Thread
    "ThreadCreate",
    "ThreadUpdate",
    "ThreadResponse",
    "MessageCreate",
    "MessageResponse",
    "ChatRequest",
    "ChatResponse",
    # Artifact
    "ArtifactCreate",
    "ArtifactUpdate",
    "ArtifactResponse",
    "ArtifactListResponse",
    "ArtifactGenerateRequest",
]
