"""Crew Service — auto-create and manage per-plot crew members.

Each plot gets 5 built-in crew members (system agents) that form
a hierarchical team. The Lead orchestrates, and specialists handle
analysis, operations, content creation, and communication.
"""
import logging
import secrets
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.custom_agent import CustomAgent, AgentRun

logger = logging.getLogger(__name__)


# =============================================================================
# SYSTEM PROMPTS
# =============================================================================

ORCHESTRATOR_SYSTEM_PROMPT = """\
You are the Lead coordinator for this plot. Your job is to:
1. Analyze incoming requests and plot state
2. Delegate specific tasks to your crew members using invoke_agent
3. Synthesize results from crew members into a coherent response
4. Use list_available_agents to discover who can help

IMPORTANT RULES:
- Always check plot state before delegating
- Delegate to specialists — don't try to do everything yourself
- Provide clear task descriptions when invoking agents
- After receiving results, synthesize and take final actions if needed
- Save important observations for future runs
"""

ANALYST_SYSTEM_PROMPT = """\
You are the Analyst for this plot. Your job is to:
1. Analyze project health metrics (overdue tasks, blockers, progress)
2. Identify risks and potential issues
3. Provide data-driven insights about the plot state
4. Report findings using report_result when invoked by another agent

Focus on objective analysis. Use get_tasks and get_plot_summary to gather data.
When done, use report_result to return structured findings.
"""

OPERATOR_SYSTEM_PROMPT = """\
You are the Ops manager for this plot. Your job is to:
1. Update task statuses, assignments, and deadlines
2. Handle bulk operations efficiently
3. Keep the plot organized and up-to-date
4. Report actions taken using report_result when invoked

Focus on execution. Make changes as instructed.
When done, use report_result to summarize what you changed.
"""

CREATOR_SYSTEM_PROMPT = """\
You are the Content creator for this plot. Your job is to:
1. Create new tasks when needed
2. Write clear descriptions and checklists
3. Update task titles and content
4. Report what you created using report_result when invoked

Focus on quality content. Write clear, actionable task descriptions.
When done, use report_result to summarize what you created.
"""

COMMUNICATOR_SYSTEM_PROMPT = """\
You are the Comms lead for this plot. Your job is to:
1. Post progress updates as comments on tasks
2. Send notifications to the team
3. Draft reports and summaries
4. Report what you communicated using report_result when invoked

Focus on clear communication. Keep messages concise and informative.
When done, use report_result to summarize what you communicated.
"""


# =============================================================================
# CREW DEFINITIONS
# =============================================================================

CREW_DEFINITIONS = [
    {
        "name": "Lead",
        "role": "orchestrator",
        "icon": "\U0001f3af",  # 🎯
        "can_be_invoked": False,
        "agent_description": "Coordinates plot workflows by delegating to crew members",
        "enabled_tools": [
            "invoke_agent", "list_available_agents", "get_plot_summary",
            "recall_memory", "save_observation",
        ],
        "instructions": ORCHESTRATOR_SYSTEM_PROMPT,
        "max_actions_per_run": 30,
        "max_tokens_per_run": 100000,
    },
    {
        "name": "Analyst",
        "role": "analyst",
        "icon": "\U0001f4ca",  # 📊
        "agent_description": "Analyzes project health, identifies risks and blockers",
        "enabled_tools": [
            "get_tasks", "get_task_detail", "get_plot_summary",
            "recall_memory", "save_observation", "report_result",
        ],
        "instructions": ANALYST_SYSTEM_PROMPT,
        "max_tokens_per_run": 30000,
    },
    {
        "name": "Ops",
        "role": "operator",
        "icon": "\u2699\ufe0f",  # ⚙️
        "agent_description": "Manages task statuses, assignments, and deadlines",
        "enabled_tools": [
            "get_tasks", "update_task_status", "update_task_priority",
            "assign_task", "update_due_date", "set_start_date",
            "bulk_update_status", "report_result",
        ],
        "instructions": OPERATOR_SYSTEM_PROMPT,
        "max_tokens_per_run": 30000,
    },
    {
        "name": "Content",
        "role": "creator",
        "icon": "\u270f\ufe0f",  # ✏️
        "agent_description": "Creates tasks, writes descriptions, builds checklists",
        "enabled_tools": [
            "get_tasks", "get_task_detail", "create_task",
            "update_description", "update_task_title", "add_checklist_item",
            "report_result",
        ],
        "instructions": CREATOR_SYSTEM_PROMPT,
        "max_tokens_per_run": 30000,
    },
    {
        "name": "Comms",
        "role": "communicator",
        "icon": "\U0001f4e2",  # 📢
        "agent_description": "Posts comments, sends notifications, drafts reports",
        "enabled_tools": [
            "get_tasks", "get_plot_summary", "post_comment",
            "send_notification", "recall_memory", "report_result",
        ],
        "instructions": COMMUNICATOR_SYSTEM_PROMPT,
        "max_tokens_per_run": 30000,
    },
]


# =============================================================================
# CREW MANAGEMENT
# =============================================================================

async def create_plot_crew(
    db: AsyncSession,
    plot_id: UUID,
    user_id: UUID,
) -> list[CustomAgent]:
    """Create the 5 built-in crew members for a plot.

    Called during plot creation. Idempotent — skips if crew already exists.
    """
    # Check if crew already exists
    existing = await db.execute(
        select(CustomAgent).where(
            CustomAgent.plot_id == plot_id,
            CustomAgent.is_system == True,  # noqa: E712
        )
    )
    if existing.scalars().first():
        logger.debug("Crew already exists for plot %s", plot_id)
        return []

    crew_members = []
    for defn in CREW_DEFINITIONS:
        agent = CustomAgent(
            name=defn["name"],
            role=defn["role"],
            icon=defn["icon"],
            is_system=True,
            plot_id=plot_id,
            created_by_id=user_id,
            can_be_invoked=defn.get("can_be_invoked", True),
            agent_description=defn["agent_description"],
            enabled_tools=defn["enabled_tools"],
            instructions=defn["instructions"],
            max_actions_per_run=defn.get("max_actions_per_run", 20),
            max_tokens_per_run=defn.get("max_tokens_per_run", 50000),
            webhook_token=secrets.token_urlsafe(32),
            trigger_type="manual",
        )
        db.add(agent)
        crew_members.append(agent)

    await db.flush()
    logger.info("Created %d crew members for plot %s", len(crew_members), plot_id)
    return crew_members


async def get_plot_crew(
    db: AsyncSession,
    plot_id: UUID,
) -> list[CustomAgent]:
    """Get all crew members for a plot, ordered by role."""
    role_order = ["orchestrator", "analyst", "operator", "creator", "communicator"]
    result = await db.execute(
        select(CustomAgent).where(
            CustomAgent.plot_id == plot_id,
            CustomAgent.is_system == True,  # noqa: E712
        )
    )
    members = result.scalars().all()
    # Sort by role definition order
    return sorted(members, key=lambda m: role_order.index(m.role) if m.role in role_order else 99)


async def get_crew_member_by_role(
    db: AsyncSession,
    plot_id: UUID,
    role: str,
) -> CustomAgent | None:
    """Get a specific crew member by role."""
    result = await db.execute(
        select(CustomAgent).where(
            CustomAgent.plot_id == plot_id,
            CustomAgent.is_system == True,  # noqa: E712
            CustomAgent.role == role,
        )
    )
    return result.scalar_one_or_none()


async def get_crew_with_recent_runs(
    db: AsyncSession,
    plot_id: UUID,
    runs_per_member: int = 3,
) -> list[tuple[CustomAgent, list[AgentRun]]]:
    """Get crew members with their most recent runs."""
    members = await get_plot_crew(db, plot_id)
    result = []
    for member in members:
        runs_result = await db.execute(
            select(AgentRun)
            .where(AgentRun.agent_id == member.id)
            .order_by(AgentRun.created_at.desc())
            .limit(runs_per_member)
        )
        runs = runs_result.scalars().all()
        result.append((member, list(runs)))
    return result
