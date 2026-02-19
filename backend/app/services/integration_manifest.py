"""Pydantic models to validate integration manifest JSON."""
from typing import Optional
from pydantic import BaseModel, Field


class AuthConfig(BaseModel):
    """Auth configuration for a provider."""
    type: str = "none"  # oauth2, api_key, none
    authorization_url: Optional[str] = None
    token_url: Optional[str] = None
    client_id: Optional[str] = None
    client_secret: Optional[str] = None
    scopes: list[str] = Field(default_factory=list)


class ConfigField(BaseModel):
    """A user-configurable field for an integration."""
    key: str
    label: str
    type: str = "text"  # text, number, boolean, select, multi_select, channel_picker, repo_picker
    required: bool = False
    default: Optional[str] = None
    placeholder: Optional[str] = None
    options: list[dict] = Field(default_factory=list)  # For select types: [{"value": "x", "label": "X"}]


class TriggerDef(BaseModel):
    """A trigger definition — what events activate this integration."""
    event: str  # e.g., "task.created", "task.status_changed"
    filter: Optional[dict] = None  # e.g., {"new_status": "done"}
    label: str = ""


class ActionDef(BaseModel):
    """An action definition — what HTTP call to make."""
    key: str
    label: str
    method: str = "POST"
    url: str
    headers: dict[str, str] = Field(default_factory=dict)
    body_template: Optional[dict] = None
    triggers: list[str] = Field(default_factory=list)
    ai_description: Optional[str] = None
    ai_param_schema: Optional[dict] = None


class IntegrationManifest(BaseModel):
    """Full manifest for an integration provider."""
    version: str = "1"
    auth: AuthConfig = Field(default_factory=AuthConfig)
    config_schema: list[ConfigField] = Field(default_factory=list)
    triggers: list[TriggerDef] = Field(default_factory=list)
    actions: list[ActionDef] = Field(default_factory=list)
    rate_limit_per_minute: int = 60
    rate_limit_per_hour: int = 600
