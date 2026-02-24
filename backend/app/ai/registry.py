"""
Agent Registry
==============
Configurable registry for all AI agents. Centralizes agent metadata,
capabilities, and enables agent-to-agent composition via registry lookups.
"""

import logging
from dataclasses import dataclass, field
from typing import Any

logger = logging.getLogger("app.ai.registry")


@dataclass
class AgentSpec:
    """Specification for a registered agent."""
    name: str
    description: str
    agent_class: type
    capabilities: list[str] = field(default_factory=list)
    temperature: float | None = None
    model: str | None = None  # None = use default LLMClient
    max_tokens: int = 4096
    supports_mcp: bool = False
    is_background: bool = False  # True for agents that run as background jobs


class AgentRegistry:
    """Central registry for all AI agents.

    Enables:
    - Agent discovery by name or capability
    - Agent-to-agent composition via registry lookups
    - Per-plot agent configuration (which agents are active)
    - Dynamic agent instantiation
    """

    def __init__(self):
        self._agents: dict[str, AgentSpec] = {}

    def register(
        self,
        name: str,
        agent_class: type,
        description: str = "",
        capabilities: list[str] | None = None,
        temperature: float | None = None,
        model: str | None = None,
        max_tokens: int = 4096,
        supports_mcp: bool = False,
        is_background: bool = False,
    ) -> None:
        """Register an agent with its metadata."""
        spec = AgentSpec(
            name=name,
            description=description,
            agent_class=agent_class,
            capabilities=capabilities or [],
            temperature=temperature,
            model=model,
            max_tokens=max_tokens,
            supports_mcp=supports_mcp,
            is_background=is_background,
        )
        self._agents[name] = spec
        logger.debug(f"[Registry] Registered agent: {name}")

    def get(self, name: str) -> AgentSpec | None:
        """Get an agent spec by name."""
        return self._agents.get(name)

    def get_by_capability(self, capability: str) -> list[AgentSpec]:
        """Find all agents that have a specific capability."""
        return [
            spec for spec in self._agents.values()
            if capability in spec.capabilities
        ]

    def list_agents(self) -> list[AgentSpec]:
        """List all registered agents."""
        return list(self._agents.values())

    def instantiate(self, name: str, **kwargs) -> Any:
        """Create an instance of a registered agent."""
        spec = self._agents.get(name)
        if not spec:
            raise ValueError(f"Agent '{name}' not registered")
        return spec.agent_class(**kwargs)

    def is_registered(self, name: str) -> bool:
        """Check if an agent is registered."""
        return name in self._agents


# =============================================================================
# GLOBAL REGISTRY INSTANCE
# =============================================================================

registry = AgentRegistry()


def _register_all():
    """Register all built-in agents."""
    from app.ai.agents import (
        RouterAgent,
        PlannerAgent,
        SchedulerAgent,
        ValidatorAgent,
        SurgeonAgent,
        ArtifactGenAgent,
        ChatAgent,
        PlotIntentRouter,
        PlotReadAgent,
        UnifiedSurgeonAgent,
        ProgressAgent,
        ResearchAgent,
        ReviewAgent,
        CommunicationAgent,
    )
    from app.ai.config import (
        TEMP_CLASSIFICATION,
        TEMP_MODIFICATION,
        TEMP_DETAILS,
        TEMP_STRUCTURE,
        TEMP_CREATIVE,
    )

    # Core pipeline agents
    registry.register(
        name="router",
        agent_class=RouterAgent,
        description="Classify natural language prompts into intent, complexity, and structure",
        capabilities=["classify", "route"],
        temperature=TEMP_CLASSIFICATION,
    )
    registry.register(
        name="planner",
        agent_class=PlannerAgent,
        description="Generate complete plot structure with phases and detailed tasks",
        capabilities=["generate", "structure", "enrich"],
        temperature=TEMP_STRUCTURE,
        max_tokens=8192,
    )
    registry.register(
        name="scheduler",
        agent_class=SchedulerAgent,
        description="Assign dates using dependency graph (no LLM)",
        capabilities=["schedule", "dates", "dependencies"],
    )
    registry.register(
        name="validator",
        agent_class=ValidatorAgent,
        description="Quality gates for generated plots (rule-based, no LLM)",
        capabilities=["validate", "quality"],
    )
    registry.register(
        name="surgeon",
        agent_class=SurgeonAgent,
        description="Three-phase surgical updates to existing plots",
        capabilities=["modify", "update", "remove"],
        temperature=TEMP_MODIFICATION,
        max_tokens=8192,
    )
    registry.register(
        name="unified_surgeon",
        agent_class=UnifiedSurgeonAgent,
        description="Single-pass surgical updates (classify + assess + update)",
        capabilities=["modify", "update", "remove"],
        temperature=TEMP_MODIFICATION,
        max_tokens=8192,
    )
    registry.register(
        name="artifact_gen",
        agent_class=ArtifactGenAgent,
        description="Generate professional artifacts (documents, spreadsheets, etc.)",
        capabilities=["generate", "artifact"],
        temperature=TEMP_STRUCTURE,
        max_tokens=8192,
        supports_mcp=True,
    )
    registry.register(
        name="chat",
        agent_class=ChatAgent,
        description="Contextual conversation within task threads",
        capabilities=["chat", "converse", "actions"],
        temperature=TEMP_CREATIVE,
        supports_mcp=True,
    )
    registry.register(
        name="intent_router",
        agent_class=PlotIntentRouter,
        description="Fast intent classification for plot-level chat",
        capabilities=["classify", "route"],
        temperature=TEMP_CLASSIFICATION,
    )
    registry.register(
        name="read_agent",
        agent_class=PlotReadAgent,
        description="Answer questions about existing plots",
        capabilities=["read", "analyze", "answer"],
        temperature=TEMP_CREATIVE,
        supports_mcp=True,
    )

    # New specialized agents
    registry.register(
        name="progress",
        agent_class=ProgressAgent,
        description="Analyze plot progress and generate actionable insights",
        capabilities=["analyze", "insights", "progress", "health"],
        temperature=TEMP_CLASSIFICATION,
    )
    registry.register(
        name="research",
        agent_class=ResearchAgent,
        description="Research and enrich vague tasks with detailed subtasks",
        capabilities=["research", "enrich", "breakdown"],
        temperature=TEMP_DETAILS,
        supports_mcp=True,
    )
    registry.register(
        name="review",
        agent_class=ReviewAgent,
        description="Review artifacts and tasks for quality and completeness",
        capabilities=["review", "quality", "assess"],
        temperature=TEMP_CLASSIFICATION,
    )
    registry.register(
        name="communication",
        agent_class=CommunicationAgent,
        description="Draft professional communications from plot state",
        capabilities=["communicate", "draft", "report"],
        temperature=TEMP_CREATIVE,
    )


# Auto-register on import
_register_all()
