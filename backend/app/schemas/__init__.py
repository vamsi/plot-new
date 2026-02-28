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
from app.schemas.phase import (
    PhaseCreate,
    PhaseUpdate,
    PhaseResponse,
    PhaseReorderItem,
)
from app.schemas.plot import (
    PlotCreate,
    PlotUpdate,
    PlotResponse,
    PlotListResponse,
    PlotGenerateRequest,
    PhaseConfig,
    RiskItem,
)
from app.schemas.task import (
    TaskCreate,
    TaskUpdate,
    TaskResponse,
    TaskListResponse,
    TaskListWithContext,
    TaskActivityResponse,
    TaskDependencyUpdate,
    DependencyInfo,
    AddDependencyRequest,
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
    ArtifactListWithContext,
    ArtifactGenerateRequest,
)
from app.schemas.plot_collaborator import (
    CollaboratorAdd,
    CollaboratorUpdate,
    CollaboratorResponse,
    CollaboratorUserInfo,
)
from app.schemas.integration import (
    IntegrationProviderResponse,
    IntegrationProviderListResponse,
    IntegrationInstanceCreate,
    IntegrationInstanceUpdate,
    IntegrationInstanceResponse,
    WebhookDeliveryResponse,
    TestEventRequest,
)
from app.schemas.property import (
    PropertyDefinitionResponse,
    PropertyDefinitionCreate,
    PropertyDefinitionUpdate,
    SelectOptionResponse,
    SelectOptionCreate,
    SelectOptionUpdate,
    PropertyValueSet,
    PropertyValueResponse,
    PropertyReorderItem,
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
    # Phase
    "PhaseCreate",
    "PhaseUpdate",
    "PhaseResponse",
    "PhaseReorderItem",
    # Plot
    "PlotCreate",
    "PlotUpdate",
    "PlotResponse",
    "PlotListResponse",
    "PlotGenerateRequest",
    "PhaseConfig",
    "RiskItem",
    # Task
    "TaskCreate",
    "TaskUpdate",
    "TaskResponse",
    "TaskListResponse",
    "TaskListWithContext",
    "TaskActivityResponse",
    "TaskDependencyUpdate",
    "DependencyInfo",
    "AddDependencyRequest",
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
    "ArtifactListWithContext",
    "ArtifactGenerateRequest",
    # Collaborator
    "CollaboratorAdd",
    "CollaboratorUpdate",
    "CollaboratorResponse",
    "CollaboratorUserInfo",
    # Property
    "PropertyDefinitionResponse",
    "PropertyDefinitionCreate",
    "PropertyDefinitionUpdate",
    "SelectOptionResponse",
    "SelectOptionCreate",
    "SelectOptionUpdate",
    "PropertyValueSet",
    "PropertyValueResponse",
    "PropertyReorderItem",
    # Integration
    "IntegrationProviderResponse",
    "IntegrationProviderListResponse",
    "IntegrationInstanceCreate",
    "IntegrationInstanceUpdate",
    "IntegrationInstanceResponse",
    "WebhookDeliveryResponse",
    "TestEventRequest",
]
