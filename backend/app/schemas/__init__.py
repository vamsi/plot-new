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
from app.schemas.phase import (
    PhaseCreate,
    PhaseUpdate,
    PhaseResponse,
    PhaseReorderItem,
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
from app.schemas.task import (
    TaskCreate,
    TaskUpdate,
    TaskResponse,
    TaskListResponse,
    TaskActivityResponse,
    TaskDependencyUpdate,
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
from app.schemas.attachment import (
    AttachmentCreate,
    AttachmentUpdate,
    AttachmentResponse,
    AttachmentListResponse,
    AttachmentGenerateRequest,
)
from app.schemas.plan_collaborator import (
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
    ApiKeyStore,
    OAuthInitResponse,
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
    # Workspace
    "WorkspaceCreate",
    "WorkspaceUpdate",
    "WorkspaceResponse",
    "WorkspaceListResponse",
    # Phase
    "PhaseCreate",
    "PhaseUpdate",
    "PhaseResponse",
    "PhaseReorderItem",
    # Plan
    "PlanCreate",
    "PlanUpdate",
    "PlanResponse",
    "PlanListResponse",
    "PlanGenerateRequest",
    "PhaseConfig",
    "RiskItem",
    # Task
    "TaskCreate",
    "TaskUpdate",
    "TaskResponse",
    "TaskListResponse",
    "TaskActivityResponse",
    "TaskDependencyUpdate",
    # Thread
    "ThreadCreate",
    "ThreadUpdate",
    "ThreadResponse",
    "MessageCreate",
    "MessageResponse",
    "ChatRequest",
    "ChatResponse",
    # Attachment
    "AttachmentCreate",
    "AttachmentUpdate",
    "AttachmentResponse",
    "AttachmentListResponse",
    "AttachmentGenerateRequest",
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
    "ApiKeyStore",
    "OAuthInitResponse",
    "WebhookDeliveryResponse",
    "TestEventRequest",
]
