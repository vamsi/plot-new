"""
Decomposition Engine
====================
Orchestrates agents and writes results to the database
using your existing SQLAlchemy models.
"""

import logging
import re
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.plot import Plot
from app.models.phase import Phase
from app.models.task import Task, TaskDependency
from app.models.artifact import Artifact
from app.models.thread import Thread, Message
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.enum import ArtifactType, MessageRole

from app.services.events import emit_events_batch
from app.ai.client import LLMClient, llm, track_usage, record_llm_usage
from app.ai.mcp import mcp_manager
from app.ai.mcp.tools import mcp_tools_to_anthropic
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
    SkillTargetResolver,
)
from app.ai.schemas import Classification
from app.ai.shapes import get_shape_spec, infer_output_shape
from app.ai.views import generate_views
from app.ai.config import COMPLEXITY_TARGETS, MAX_CONTEXT_TASKS, compute_time_horizon, TEMP_CLASSIFICATION

logger = logging.getLogger("app.ai.engine")


# =============================================================================
# STATUS/PRIORITY MAPPING
# =============================================================================

_STATUS_MAP = {
    "todo": "todo",
    "in_progress": "in_progress",
    "done": "done",
    "blocked": "blocked",
    "cancelled": "cancelled",
}

_PRIORITY_MAP = {
    "critical": "critical",
    "high": "high",
    "medium": "medium",
    "low": "low",
}

_ARTIFACT_TYPE_MAP = {
    "spreadsheet": ArtifactType.SPREADSHEET,
    "document": ArtifactType.DOCUMENT,
    "checklist": ArtifactType.CHECKLIST,
    "email": ArtifactType.EMAIL,
    "visual": ArtifactType.VISUAL,
    "code": ArtifactType.CODE,
    "custom": ArtifactType.CUSTOM,
}


def _build_preview(artifact_type: str, content: dict) -> dict | None:
    """Extract lightweight preview data from full artifact content for grid display."""
    try:
        if artifact_type == "spreadsheet":
            headers = content.get("headers", [])
            rows = content.get("rows", [])
            return {
                "headers": headers[:4],
                "rows": [r[:4] for r in rows[:3]],
                "total_rows": len(rows),
            }
        elif artifact_type == "checklist":
            items = content.get("items", [])
            return {
                "items": items[:4],
                "total_items": len(items),
                "checked_count": sum(1 for i in items if i.get("checked")),
            }
        elif artifact_type == "document":
            sections = content.get("sections", [])
            preview_sections = []
            for s in sections[:2]:
                preview_sections.append({
                    "heading": s.get("heading", ""),
                    "content": (s.get("content", "") or "")[:200],
                })
            return {"sections": preview_sections, "total_sections": len(sections)}
        elif artifact_type == "email":
            return {
                "subject": content.get("subject", ""),
                "to": content.get("to", ""),
                "body_preview": (content.get("body", "") or "")[:150],
            }
        elif artifact_type == "code":
            code_content = content.get("content", "")
            lines = code_content.split("\n") if code_content else []
            return {
                "filename": content.get("filename", ""),
                "language": content.get("language", ""),
                "preview_lines": lines[:5],
                "total_lines": len(lines),
            }
        elif artifact_type == "visual":
            return {
                "description": (content.get("description", "") or "")[:200],
                "layout": content.get("layout", ""),
                "element_count": len(content.get("elements", [])),
            }
    except Exception:
        logger.debug("Failed to build artifact preview for type=%s", artifact_type)
    return None


class DecompositionEngine:
    """
    Single entry point for all AI operations.

    Methods:
        generate_plot()     → Full plot from prompt
        update_plot()       → Surgical update to existing plot
        generate_artifact() → On-demand artifact for a task
        chat()              → Contextual conversation on a task thread
    """

    def __init__(self):
        self.router = RouterAgent()
        self.planner = PlannerAgent()
        self.scheduler = SchedulerAgent()
        self.validator = ValidatorAgent()
        self.surgeon = SurgeonAgent()
        self.artifact_gen = ArtifactGenAgent()
        self.chat_agent = ChatAgent()
        self.intent_router = PlotIntentRouter()
        # Escalation router uses the primary model when fast-router confidence is borderline.
        self.intent_router_precise = PlotIntentRouter(client=llm)
        self.read_agent = PlotReadAgent()
        self.unified_surgeon = UnifiedSurgeonAgent()
        self.progress_agent = ProgressAgent()
        self.research_agent = ResearchAgent()
        self.review_agent = ReviewAgent()
        self.communication_agent = CommunicationAgent()

    # =========================================================================
    # GENERATE PLOT
    # =========================================================================

    async def generate_plot(
        self,
        db: AsyncSession,
        user_id,
        prompt: str,
        team_size: int | None = None,
        target_date: str | None = None,
        complexity: str | None = None,
        intent: str | None = None,
        task_target: int | None = None,
    ) -> Plot:
        """
        Generate a complete plot from a natural language prompt.

        Pipeline: Router → Architect → Enricher → Scheduler → Validator → DB Write

        If complexity and intent are provided, skips Router agent to save tokens.

        Returns the created Plot SQLAlchemy object with tasks loaded.
        """
        # ── Step 1: Classify ──
        logger.info(f"[Engine] Generating plot for: {prompt[:80]}...")

        if complexity and intent:
            # Build synthetic classification from pre-selected values
            default_tasks, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
            final_task_target = task_target or default_tasks
            inferred_shape = infer_output_shape(intent, prompt, complexity)

            classification = Classification(
                intent=intent,
                complexity=complexity,
                certainty="high",
                time_horizon_days=compute_time_horizon(complexity, target_date),
                is_work=intent not in ("personal", "learn"),
                task_target=final_task_target,
                group_target=default_groups,
                title=prompt[:100],
                summary=prompt[:200],
                assumptions=[],
                output_shape=inferred_shape,
            )
            logger.info(f"[Engine] Using pre-selected: intent={intent}, complexity={complexity}, shape={inferred_shape}, tasks={final_task_target}")
        else:
            classification = await self.router.run(
                prompt=prompt,
                team_size=team_size,
                target_date=target_date,
            )

        # ── Step 2: Plan (single-pass: phases + detailed tasks) ──
        from app.services.agent_memory import get_memory_context
        memory_context = await get_memory_context(db, user_id)

        planner_result = await self.planner.run(
            prompt=prompt, classification=classification, memory_context=memory_context,
        )

        # ── Build title→ID map for dependency resolution ──
        title_to_id: dict[str, str] = {}
        task_data_list: list[dict] = []

        for ec in planner_result.tasks:
            task_id = str(uuid.uuid4())
            title_to_id[ec.title.lower().strip()] = task_id

            task_data_list.append({
                "id": task_id,
                "title": ec.title,
                "description": ec.description,
                "phase": ec.phase_slug,
                "order": ec.order,
                "status": ec.status,
                "priority": ec.priority,
                "estimate_hours": ec.estimate_hours,
                "blocked_by_titles": ec.blocked_by_titles,
                "checklist": [item.model_dump() for item in ec.checklist],
                "acceptance_criteria": ec.acceptance_criteria,
                "role": ec.role,
                "artifact_hints": [h.model_dump() for h in ec.artifact_hints],
            })

        # ── Resolve dependencies (title → ID) ──
        dependencies: list[tuple[str, str]] = []  # (task_id, depends_on_id)
        for td in task_data_list:
            for dep_title in td["blocked_by_titles"]:
                dep_id = self._resolve_title(dep_title, title_to_id)
                if dep_id and dep_id != td["id"]:
                    dependencies.append((td["id"], dep_id))

        # ── Step 4: Schedule ──
        estimates = {td["id"]: td["estimate_hours"] for td in task_data_list}
        plot_start = date.fromisoformat(target_date) if target_date else date.today()
        # If target_date is specified, it's the END date — start from today
        if target_date:
            plot_start = date.today()

        shape_spec = get_shape_spec(classification.output_shape)
        sched_result = await self.scheduler.run(
            task_ids=[td["id"] for td in task_data_list],
            estimates=estimates,
            dependencies=dependencies,
            plot_start=plot_start,
            is_work=classification.is_work,
            scheduler_mode=shape_spec.scheduler_mode,
        )

        # Apply schedule to task data
        for td in task_data_list:
            sched = sched_result["schedule"].get(td["id"], {})
            td["due_date"] = sched.get("due_date")

        # ── Step 3: Validate ──
        validation = await self.validator.run(
            tasks=task_data_list,
            phases=[p.model_dump() for p in planner_result.phases],
            classification=classification,
            dag_issues=sched_result.get("dag_issues", []),
            output_shape=classification.output_shape,
        )

        # ── Step 4: Write to Database ──
        plot = await self._write_plot_to_db(
            db=db,
            user_id=user_id,
            prompt=prompt,
            classification=classification,
            phases=planner_result.phases,
            task_data_list=task_data_list,
            dependencies=dependencies,
            sched_result=sched_result,
            validation=validation,
        )

        logger.info(
            f"[Engine] Plot '{plot.name}' created: {plot.total_tasks} tasks, "
            f"score={plot.plot_score}, duration={plot.duration_days}d"
        )
        return plot

    # =========================================================================
    # UPDATE PLOT
    # =========================================================================

    async def update_plot(
        self,
        db: AsyncSession,
        plot_id,
        instruction: str,
        user_id=None,
    ) -> dict:
        """
        Surgically update an existing plot.

        Returns:
            {
                "added_count": int,
                "removed_count": int,
                "modified_count": int,
                "preserved_count": int,
                "change_type": str,
            }
        """
        # Load plot + tasks + phases
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        plot_phases = result.scalars().all()
        phase_id_to_slug = {p.id: p.slug for p in plot_phases}
        slug_to_phase_id = {p.slug: p.id for p in plot_phases}

        result = await db.execute(
            select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build task list and phase map for UnifiedSurgeon (single LLM call)
        phase_map = ", ".join(f"{p.slug} → {p.name}" for p in plot_phases)
        phase_slugs = [p.slug for p in plot_phases]
        task_lines = []
        for c in tasks:
            slug = phase_id_to_slug.get(c.phase_id, "unknown")
            desc = (c.description or "")[:80]
            task_lines.append(f"- [{slug}] {c.title}: {desc}")
        task_list = "\n".join(task_lines)
        max_order = max((c.order or 0 for c in tasks), default=0)

        # Run unified surgeon (1 LLM call instead of 3)
        with track_usage() as tracker:
            surgeon_result = await self.unified_surgeon.run(
                plot_title=plot.name,
                total_tasks=len(tasks),
                phase_map=phase_map,
                phase_slugs=phase_slugs,
                task_list=task_list,
                instruction=instruction,
                max_order=max_order,
            )

        if user_id:
            await record_llm_usage(
                db, tracker=tracker,
                model=self.unified_surgeon.llm.model,
                provider=self.unified_surgeon.llm.provider,
                request_type="plot_update",
                user_id=user_id,
                plot_id=plot_id,
            )

        # Apply changes to DB
        title_to_task = {c.title.lower().strip(): c for c in tasks}

        # Track changes for response
        added_tasks = []
        modified_tasks = []
        removed_tasks = []

        # Remove tasks (soft-delete)
        removed_count = 0
        for title in surgeon_result.removed_titles:
            task = title_to_task.get(title.lower().strip())
            if task:
                removed_tasks.append({"id": str(task.id), "title": task.title})
                task.trashed_at = datetime.now(timezone.utc)
                removed_count += 1

        # Modify tasks
        modified_count = 0
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None
        for mod in surgeon_result.modified_tasks:
            task = title_to_task.get(mod.original_title.lower().strip())
            if task:
                task.title = mod.title
                task.description = mod.description
                mod_phase_id = slug_to_phase_id.get(mod.phase_slug)
                if mod_phase_id is None and first_phase_id is not None:
                    logger.warning(f"Modified task '{mod.title}' had unknown phase slug '{mod.phase_slug}', assigned to first phase")
                    mod_phase_id = first_phase_id
                task.phase_id = mod_phase_id
                suggestions = task.ai_suggestions or {}
                suggestions["checklist"] = [item.model_dump() for item in mod.checklist]
                suggestions["acceptance_criteria"] = mod.acceptance_criteria
                task.ai_suggestions = suggestions
                modified_tasks.append({"id": str(task.id), "title": task.title})
                modified_count += 1

        # Add new tasks
        added_count = 0
        for nc in surgeon_result.new_tasks:
            max_order += 1
            nc_phase_id = slug_to_phase_id.get(nc.phase_slug)
            if nc_phase_id is None and first_phase_id is not None:
                logger.warning(f"New task '{nc.title}' had unknown phase slug '{nc.phase_slug}', assigned to first phase")
                nc_phase_id = first_phase_id
            new_task = Task(
                title=nc.title,
                description=nc.description,
                status=_STATUS_MAP.get(nc.status, "todo"),
                priority=_PRIORITY_MAP.get(nc.priority, "medium"),
                phase_id=nc_phase_id,
                order=max_order,
                ai_generated=True,
                ai_suggestions={
                    "checklist": [item.model_dump() for item in nc.checklist],
                    "acceptance_criteria": nc.acceptance_criteria,
                    "role": nc.role,
                    "estimate_hours": nc.estimate_hours,
                    "artifact_hints": [h.model_dump() for h in nc.artifact_hints],
                },
                plot_id=plot_id,
                created_by_id=plot.created_by_id,
            )
            db.add(new_task)
            added_tasks.append({"task": new_task, "title": nc.title})
            added_count += 1

        # Update plot task count
        plot.total_tasks = (plot.total_tasks or 0) - removed_count + added_count

        # Flush to get IDs for new tasks
        await db.flush()

        # Build added_tasks list with IDs now available
        added_tasks_result = [
            {"id": str(item["task"].id), "title": item["title"]}
            for item in added_tasks
        ]

        await db.commit()

        # Emit domain events for webhook dispatch
        plot_info = {"id": str(plot.id), "name": plot.name}
        events = []
        for item in added_tasks:
            t = item["task"]
            events.append({
                "event_type": "task.created", "plot_id": plot.id,
                "task_id": t.id, "user_id": plot.created_by_id,
                "payload": {"task": {"id": str(t.id), "title": t.title, "status": str(t.status)}, "plot": plot_info},
            })
        for item in modified_tasks:
            events.append({
                "event_type": "task.updated", "plot_id": plot.id,
                "user_id": plot.created_by_id,
                "payload": {"task": item, "plot": plot_info},
            })
        for item in removed_tasks:
            events.append({
                "event_type": "task.deleted", "plot_id": plot.id,
                "user_id": plot.created_by_id,
                "payload": {"task": item, "plot": plot_info},
            })
        try:
            await emit_events_batch(db, events)
        except Exception:
            logger.warning("[Engine] Failed to emit events for plot update", exc_info=True)

        preserved_count = len(tasks) - removed_count - modified_count
        logger.info(
            f"[Engine] Plot '{plot.name}' updated: "
            f"+{added_count} ~{modified_count} -{removed_count} "
            f"={preserved_count}"
        )

        return {
            "added_count": added_count,
            "removed_count": removed_count,
            "modified_count": modified_count,
            "preserved_count": preserved_count,
            "change_type": surgeon_result.change_type,
            "added_tasks": added_tasks_result,
            "modified_tasks": modified_tasks,
            "removed_tasks": removed_tasks,
        }

    # =========================================================================
    # GENERATE ARTIFACT
    # =========================================================================

    async def generate_artifact(
        self,
        db: AsyncSession,
        task_id,
        user_id,
        artifact_type: str,
        artifact_title: str,
    ) -> Artifact:
        """Generate an artifact for a task and save to DB."""
        # Load task with phase eagerly (1 query instead of 2)
        result = await db.execute(
            select(Task).options(selectinload(Task.phase)).where(Task.id == task_id)
        )
        task = result.scalar_one_or_none()
        if not task:
            raise ValueError(f"Task {task_id} not found")

        plot = await db.get(Plot, task.plot_id)

        # Neighbors for context (same phase)
        neighbor_filter = [Task.plot_id == task.plot_id, Task.id != task_id, Task.trashed_at.is_(None)]
        if task.phase_id:
            neighbor_filter.append(Task.phase_id == task.phase_id)
        neighbor_result = await db.execute(
            select(Task).where(*neighbor_filter).order_by(Task.order).limit(10)
        )
        neighbors = neighbor_result.scalars().all()
        phase_name = task.phase.name if task.phase else ""
        neighbor_titles = [f"[{phase_name}] {n.title}" for n in neighbors]

        suggestions = task.ai_suggestions or {}

        # Fetch MCP tools for user
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # Generate with token tracking
        with track_usage() as tracker:
            content = await self.artifact_gen.run(
                plot_title=plot.name if plot else "Unknown Plot",
                plot_description=plot.description if plot else "",
                task_title=task.title,
                task_description=task.description or "",
                acceptance_criteria=suggestions.get("acceptance_criteria", []),
                neighbor_tasks=neighbor_titles,
                artifact_type=artifact_type,
                artifact_title=artifact_title,
                mcp_tools=mcp_tool_defs,
                mcp_tool_executor=_mcp_executor if mcp_tools else None,
            )

        # Type label and color mapping
        type_config = {
            "spreadsheet": {"label": "Spreadsheet", "color": "#10B981", "icon": "table"},
            "document": {"label": "Document", "color": "#3B82F6", "icon": "file-text"},
            "checklist": {"label": "Checklist", "color": "#F59E0B", "icon": "check-square"},
            "email": {"label": "Email", "color": "#8B5CF6", "icon": "mail"},
            "visual": {"label": "Visual", "color": "#EC4899", "icon": "image"},
            "code": {"label": "Code", "color": "#6366F1", "icon": "code"},
        }
        config = type_config.get(artifact_type, {"label": "Custom", "color": "#6B7280", "icon": "file"})

        # Build lightweight preview for grid display
        preview = _build_preview(artifact_type, content)

        # Write to DB
        artifact = Artifact(
            title=artifact_title,
            description=f"AI-generated {artifact_type} for: {task.title}",
            artifact_type=_ARTIFACT_TYPE_MAP.get(artifact_type, ArtifactType.CUSTOM),
            content=content,
            preview_content=preview,
            type_label=config["label"],
            type_color=config["color"],
            icon=config["icon"],
            is_generated=True,
            is_suggested=False,
            task_id=task_id,
            created_by_id=user_id,
        )
        db.add(artifact)

        # Persist token usage record
        await record_llm_usage(
            db, tracker=tracker,
            model=self.artifact_gen.llm.model,
            provider=self.artifact_gen.llm.provider,
            request_type="artifact",
            user_id=user_id,
            plot_id=task.plot_id,
            task_id=task_id,
        )

        await db.flush()
        await db.commit()
        await db.refresh(artifact)

        logger.info(
            f"[Engine] Artifact '{artifact_title}' created for task '{task.title}' "
            f"({tracker.total_tokens} tokens)"
        )
        return artifact

    async def generate_artifact_with_context(
        self,
        db: AsyncSession,
        task_id,
        user_id,
        artifact_type: str,
        artifact_title: str,
        *,
        plot_title: str,
        plot_description: str,
        task_title: str,
        task_description: str,
        acceptance_criteria: list[str],
        neighbor_titles: list[str],
        plot_id=None,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ) -> Artifact:
        """Generate an artifact using pre-loaded context (no extra DB reads).

        This is the batch-optimized path: the caller pre-loads the plot, tasks,
        phases, and neighbors once and passes the resolved strings here.
        Only the final Artifact + LLMUsage INSERT hits the DB.
        """
        with track_usage() as tracker:
            content = await self.artifact_gen.run(
                plot_title=plot_title,
                plot_description=plot_description,
                task_title=task_title,
                task_description=task_description,
                acceptance_criteria=acceptance_criteria,
                neighbor_tasks=neighbor_titles,
                artifact_type=artifact_type,
                artifact_title=artifact_title,
                mcp_tools=mcp_tools,
                mcp_tool_executor=mcp_tool_executor if mcp_tools else None,
            )

        type_config = {
            "spreadsheet": {"label": "Spreadsheet", "color": "#10B981", "icon": "table"},
            "document": {"label": "Document", "color": "#3B82F6", "icon": "file-text"},
            "checklist": {"label": "Checklist", "color": "#F59E0B", "icon": "check-square"},
            "email": {"label": "Email", "color": "#8B5CF6", "icon": "mail"},
            "visual": {"label": "Visual", "color": "#EC4899", "icon": "image"},
            "code": {"label": "Code", "color": "#6366F1", "icon": "code"},
        }
        config = type_config.get(artifact_type, {"label": "Custom", "color": "#6B7280", "icon": "file"})
        preview = _build_preview(artifact_type, content)

        artifact = Artifact(
            title=artifact_title,
            description=f"AI-generated {artifact_type} for: {task_title}",
            artifact_type=_ARTIFACT_TYPE_MAP.get(artifact_type, ArtifactType.CUSTOM),
            content=content,
            preview_content=preview,
            type_label=config["label"],
            type_color=config["color"],
            icon=config["icon"],
            is_generated=True,
            is_suggested=False,
            task_id=task_id,
            created_by_id=user_id,
        )
        db.add(artifact)

        await record_llm_usage(
            db, tracker=tracker,
            model=self.artifact_gen.llm.model,
            provider=self.artifact_gen.llm.provider,
            request_type="artifact",
            user_id=user_id,
            plot_id=plot_id,
            task_id=task_id,
        )

        await db.flush()
        await db.commit()
        await db.refresh(artifact)

        logger.info(
            f"[Engine] Artifact '{artifact_title}' created for task '{task_title}' "
            f"({tracker.total_tokens} tokens)"
        )
        return artifact

    # =========================================================================
    # CHAT
    # =========================================================================

    async def chat(
        self,
        db: AsyncSession,
        thread_id,
        user_id,
        message: str,
    ) -> Message:
        """Send a message to a thread and get AI response with optional actions."""
        # Load thread + task + plot
        thread = await db.get(Thread, thread_id)
        if not thread:
            raise ValueError(f"Thread {thread_id} not found")

        result = await db.execute(
            select(Task).options(selectinload(Task.phase)).where(Task.id == thread.task_id)
        )
        task = result.scalar_one_or_none()
        plot = await db.get(Plot, task.plot_id) if task else None

        # Load recent conversation history (last 20 messages — matches agent usage)
        result = await db.execute(
            select(Message)
            .where(Message.thread_id == thread_id)
            .order_by(Message.created_at.desc())
            .limit(20)
        )
        existing_messages = list(reversed(result.scalars().all()))

        history = [
            {"role": m.role.value if hasattr(m.role, 'value') else m.role, "content": m.content}
            for m in existing_messages
        ]

        # Save user message
        user_msg = Message(
            thread_id=thread_id,
            role=MessageRole.USER,
            content=message,
            user_id=user_id,
        )
        db.add(user_msg)
        await db.flush()

        # Get related tasks
        related = []
        if task:
            related_filter = [Task.plot_id == task.plot_id, Task.id != task.id, Task.trashed_at.is_(None)]
            if task.phase_id:
                related_filter.append(Task.phase_id == task.phase_id)
            result = await db.execute(
                select(Task)
                .where(*related_filter)
                .order_by(Task.order)
                .limit(8)
            )
            related = [f"{r.title} ({r.status})" for r in result.scalars().all()]

        suggestions = task.ai_suggestions or {} if task else {}

        # Phase already eager-loaded on task
        task_phase_name = task.phase.name if task and task.phase else ""

        # Get existing artifacts for context
        artifact_titles = []
        if task:
            att_result = await db.execute(
                select(Artifact).where(Artifact.task_id == task.id).limit(10)
            )
            artifact_titles = [a.title for a in att_result.scalars().all()]

        integration_prompt_block = ""

        # Fetch MCP tools for user (zero overhead if none configured)
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # Generate structured response with token tracking
        with track_usage() as tracker:
            chat_result = await self.chat_agent.run(
                plot_title=plot.name if plot else "Unknown",
                plot_description=plot.description if plot else "",
                task_title=task.title if task else "Unknown",
                task_description=task.description if task else "",
                task_status=task.status if task else "todo",
                task_priority=task.priority if task else "medium",
                task_phase=task_phase_name,
                checklist=suggestions.get("checklist", []),
                related_tasks=related,
                conversation_history=history,
                user_message=message,
                due_date=str(task.due_date) if task and task.due_date else "",
                estimate_hours=suggestions.get("estimate_hours"),
                role=suggestions.get("role", ""),
                acceptance_criteria=suggestions.get("acceptance_criteria"),
                artifacts=artifact_titles,
                integration_prompt_block=integration_prompt_block,
                mcp_tools=mcp_tool_defs,
                mcp_tool_executor=_mcp_executor if mcp_tools else None,
            )

        response_text = chat_result["message"]
        actions = chat_result.get("actions", [])

        # Execute actions on the task (may include generate_artifact which also tracks)
        executed_actions = []
        if task and actions:
            for action_data in actions:
                try:
                    result_info = await self._execute_chat_action(
                        db, task, plot, action_data, user_id
                    )
                    if result_info:
                        executed_actions.append(result_info)
                except Exception as e:
                    logger.warning(f"[Engine] Chat action failed: {action_data} — {e}")
            if executed_actions:
                await db.flush()

        # Save assistant message with actions metadata + token usage
        extra_data = {}
        if executed_actions:
            extra_data["actions"] = executed_actions

        assistant_msg = Message(
            thread_id=thread_id,
            role=MessageRole.ASSISTANT,
            content=response_text,
            model=self.chat_agent.llm.model,
            tokens_used={
                "input": tracker.total_input,
                "output": tracker.total_output,
                "total": tracker.total_tokens,
            },
            extra_data=extra_data,
        )
        db.add(assistant_msg)

        # Persist usage record
        await record_llm_usage(
            db, tracker=tracker,
            model=self.chat_agent.llm.model,
            provider=self.chat_agent.llm.provider,
            request_type="chat",
            user_id=user_id,
            plot_id=task.plot_id if task else None,
            task_id=task.id if task else None,
            thread_id=thread_id,
        )

        await db.commit()
        await db.refresh(assistant_msg)

        logger.info(
            f"[Engine] Chat response generated for thread {thread_id} "
            f"({len(executed_actions)} actions, {tracker.total_tokens} tokens)"
        )
        return assistant_msg

    async def _execute_chat_action(
        self,
        db: AsyncSession,
        task: Task,
        plot: Plot | None,
        action_data: dict,
        user_id,
    ) -> dict | None:
        """Execute a single chat action on a task. Returns action result or None."""
        action = action_data.get("action", "")
        params = action_data.get("params", {})

        if action == "update_status":
            new_status_str = params.get("status", "")
            new_status = _STATUS_MAP.get(new_status_str)
            if not new_status:
                return None
            old_status = task.status
            task.status = new_status
            task.is_done = (new_status == "done")
            # Update plot completed_tasks count
            if plot and task.is_done and old_status != "done":
                plot.completed_tasks = (plot.completed_tasks or 0) + 1
            elif plot and not task.is_done and old_status == "done":
                plot.completed_tasks = max(0, (plot.completed_tasks or 0) - 1)
            return {"action": "update_status", "old": old_status, "new": new_status_str}

        elif action == "update_priority":
            new_priority_str = params.get("priority", "")
            new_priority = _PRIORITY_MAP.get(new_priority_str)
            if not new_priority:
                return None
            old_priority = task.priority
            task.priority = new_priority
            return {"action": "update_priority", "old": old_priority, "new": new_priority_str}

        elif action == "toggle_checklist_item":
            index = params.get("index")
            if index is None:
                return None
            suggestions = task.ai_suggestions or {}
            checklist = suggestions.get("checklist", [])
            if 0 <= index < len(checklist):
                checklist[index]["checked"] = not checklist[index].get("checked", False)
                suggestions["checklist"] = checklist
                task.ai_suggestions = suggestions
                from sqlalchemy.orm.attributes import flag_modified
                flag_modified(task, "ai_suggestions")
                return {
                    "action": "toggle_checklist_item",
                    "index": index,
                    "title": checklist[index].get("title", ""),
                    "checked": checklist[index]["checked"],
                }
            return None

        elif action == "add_checklist_item":
            title = params.get("title", "").strip()
            if not title:
                return None
            suggestions = task.ai_suggestions or {}
            checklist = suggestions.get("checklist", [])
            checklist.append({"title": title, "checked": False})
            suggestions["checklist"] = checklist
            task.ai_suggestions = suggestions
            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(task, "ai_suggestions")
            return {"action": "add_checklist_item", "title": title}

        elif action == "update_description":
            new_desc = params.get("description", "").strip()
            if not new_desc:
                return None
            task.description = new_desc
            return {"action": "update_description"}

        elif action == "generate_artifact":
            att_type = params.get("artifact_type", "document")
            att_title = params.get("title", "Generated Document")
            try:
                artifact = await self.generate_artifact(
                    db=db,
                    task_id=task.id,
                    user_id=user_id,
                    artifact_type=att_type,
                    artifact_title=att_title,
                )
                return {
                    "action": "generate_artifact",
                    "artifact_id": str(artifact.id),
                    "title": att_title,
                    "type": att_type,
                }
            except Exception as e:
                logger.warning(f"[Engine] Artifact generation failed in chat action: {e}")
                return None

        elif action == "update_due_date":
            due_date_str = params.get("due_date", "")
            if not due_date_str:
                return None
            try:
                new_date = date.fromisoformat(due_date_str)
                old_date = str(task.due_date) if task.due_date else None
                task.due_date = new_date
                return {"action": "update_due_date", "old": old_date, "new": due_date_str}
            except ValueError:
                return None

        return None

    # =========================================================================
    # PLOT CHAT (Read / Clarify / Propose flow)
    # =========================================================================

    async def plot_chat(
        self,
        db: AsyncSession,
        plot_id,
        thread_id,
        user_id,
        message: str,
    ) -> dict:
        """
        Orchestrate plot-level chat: intent route → read / propose / clarify.

        Returns:
            {
                "response_type": "read" | "proposal" | "clarification",
                "content": str,
                "proposal": dict | None,
                "clarification": dict | None,
            }
        """
        from collections import Counter
        from difflib import SequenceMatcher

        # Load plot, phases, tasks, conversation history
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        plot_phases = result.scalars().all()
        phase_id_to_slug = {p.id: p.slug for p in plot_phases}
        phase_id_to_name = {p.id: p.name for p in plot_phases}
        slug_to_phase_id = {p.slug: p.id for p in plot_phases}
        phase_slugs = [p.slug for p in plot_phases]

        result = await db.execute(
            select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Load recent conversation history (last 20 — matches agent usage)
        result = await db.execute(
            select(Message)
            .where(Message.thread_id == thread_id)
            .order_by(Message.created_at.desc())
            .limit(20)
        )
        existing_messages = list(reversed(result.scalars().all()))
        history = [
            {"role": m.role.value if hasattr(m.role, 'value') else m.role, "content": m.content}
            for m in existing_messages
        ]
        # The endpoint persists the current user message before calling this method.
        # Drop that final duplicate so we don't append the same user turn twice.
        if (
            history
            and history[-1]["role"] == "user"
            and str(history[-1]["content"]).strip() == message.strip()
        ):
            history = history[:-1]

        # Pre-compute shared context once (used by multiple skill handlers)
        from app.services.agent_memory import get_memory_context
        memory_context = await get_memory_context(db, user_id, plot_id)
        context_blocks = self._build_plot_context_blocks(
            plot_phases,
            tasks,
            phase_id_to_name,
            focus_text=message,
        )

        # Fetch MCP tools for user (zero overhead if none configured)
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # Step 1: Intent classification + Step 2: Route — all tracked
        with track_usage() as tracker:
            phase_names = [p.name for p in plot_phases]
            intent_result = await self.intent_router.run(
                plot_title=plot.name,
                total_tasks=len(tasks),
                phase_names=phase_names,
                user_message=message,
            )

            # Confidence-gated escalation: rerun intent routing on the primary model
            # when fast-router confidence is borderline.
            if (
                intent_result.intent == "AMBIGUOUS" or intent_result.confidence < 0.7
            ) and intent_result.confidence >= 0.45:
                precise_intent = await self.intent_router_precise.run(
                    plot_title=plot.name,
                    total_tasks=len(tasks),
                    phase_names=phase_names,
                    user_message=message,
                )
                if precise_intent.intent != "AMBIGUOUS" and precise_intent.confidence >= 0.7:
                    intent_result = precise_intent

            # Step 2: Route based on intent
            if intent_result.intent == "AMBIGUOUS" or intent_result.confidence < 0.7:
                # Still record usage for the intent classification call
                usage_model = tracker.records[-1].model if tracker.records else self.intent_router.llm.model
                await record_llm_usage(
                    db, tracker=tracker,
                    model=usage_model,
                    provider=self.intent_router.llm.provider,
                    request_type="plot_chat",
                    user_id=user_id, plot_id=plot_id, thread_id=thread_id,
                )
                return self._handle_clarification(intent_result, message)

            if intent_result.intent == "READ":
                content = await self._handle_read(
                    plot, context_blocks, history, message,
                    mcp_tools=mcp_tool_defs,
                    mcp_tool_executor=_mcp_executor if mcp_tools else None,
                )
                result_dict = {
                    "response_type": "read",
                    "content": content,
                    "proposal": None,
                    "clarification": None,
                }
            elif intent_result.intent == "PROGRESS":
                result_dict = await self._handle_progress_chat(
                    plot, context_blocks, memory_context,
                )
            elif intent_result.intent == "RESEARCH":
                result_dict = await self._handle_research_chat(
                    db, plot, tasks, phase_id_to_name, intent_result.target_hint,
                    memory_context,
                    mcp_tools=mcp_tool_defs,
                    mcp_tool_executor=_mcp_executor if mcp_tools else None,
                )
            elif intent_result.intent == "REVIEW":
                result_dict = await self._handle_review_chat(
                    db, plot, tasks, intent_result.target_hint, memory_context,
                )
            elif intent_result.intent == "COMMUNICATE":
                result_dict = await self._handle_communicate_chat(
                    plot, plot_phases, tasks, phase_id_to_name, message,
                    context_blocks, memory_context,
                )
            else:
                # MODIFY
                proposal = await self._handle_modify(
                    plot, plot_phases, tasks, phase_id_to_slug, phase_id_to_name,
                    phase_slugs, slug_to_phase_id, message,
                )
                result_dict = {
                    "response_type": "proposal",
                    "content": proposal["summary"],
                    "proposal": proposal,
                    "clarification": None,
                }

        usage_model = tracker.records[-1].model if tracker.records else self.intent_router.llm.model
        await record_llm_usage(
            db, tracker=tracker,
            model=usage_model,
            provider=self.intent_router.llm.provider,
            request_type="plot_chat",
            user_id=user_id, plot_id=plot_id, thread_id=thread_id,
        )
        return result_dict

    async def _handle_read(
        self, plot, context_blocks, history, message,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ) -> str:
        """Call PlotReadAgent with pre-computed context blocks."""
        statistics_block, phases_block, tasks_block = context_blocks

        return await self.read_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            statistics_block=statistics_block,
            phases_block=phases_block,
            tasks_block=tasks_block,
            conversation_history=history,
            user_message=message,
            mcp_tools=mcp_tools,
            mcp_tool_executor=mcp_tool_executor,
        )

    async def _handle_modify(
        self, plot, phases, tasks, phase_id_to_slug, phase_id_to_name,
        phase_slugs, slug_to_phase_id, instruction,
    ) -> dict:
        """Call UnifiedSurgeonAgent and return proposal dict."""
        from difflib import SequenceMatcher

        # Build phase map string
        phase_map = ", ".join(f"{p.slug} → {p.name}" for p in phases)

        # Build task list
        task_lines = []
        for t in tasks:
            slug = phase_id_to_slug.get(t.phase_id, "unknown")
            desc = (t.description or "")[:80]
            task_lines.append(f"- [{slug}] {t.title}: {desc}")
        task_list = "\n".join(task_lines)

        max_order = max((t.order or 0 for t in tasks), default=0)

        result = await self.unified_surgeon.run(
            plot_title=plot.name,
            total_tasks=len(tasks),
            phase_map=phase_map,
            phase_slugs=phase_slugs,
            task_list=task_list,
            instruction=instruction,
            max_order=max_order,
        )

        # Post-generation deduplication
        existing_lower = {t.title.lower().strip() for t in tasks}

        def _is_duplicate(new_title: str) -> bool:
            nl = new_title.lower().strip()
            if nl in existing_lower:
                return True
            return any(
                SequenceMatcher(None, nl, et).ratio() > 0.85
                for et in existing_lower
            )

        result.new_tasks = [nt for nt in result.new_tasks if not _is_duplicate(nt.title)]

        return result.model_dump(mode="json")

    def _handle_clarification(self, intent_result, original_message: str) -> dict:
        """Build clarification response from ambiguous intent."""
        return {
            "response_type": "clarification",
            "content": f"I'm not sure what you'd like to do. Could you clarify?",
            "proposal": None,
            "clarification": {
                "question": f"What would you like to do with \"{original_message}\"?",
                "options": [
                    {
                        "label": "I want information",
                        "value": f"Tell me about {original_message}",
                    },
                    {
                        "label": "I want to make changes",
                        "value": f"Make changes related to {original_message}",
                    },
                ],
                "context": intent_result.reasoning,
            },
        }

    # =========================================================================
    # CHAT SKILL HANDLERS (delegate to specialized agents)
    # =========================================================================

    def _select_context_tasks(
        self,
        tasks,
        phase_id_to_name: dict,
        *,
        focus_text: str = "",
        max_tasks: int = MAX_CONTEXT_TASKS,
    ) -> tuple[list, int]:
        """Select a compact but high-signal task subset for prompt context."""
        if len(tasks) <= max_tasks:
            return list(tasks), 0

        focus_tokens = set(re.findall(r"[a-z0-9]{3,}", (focus_text or "").lower()))
        today = date.today()

        def _score(task) -> int:
            score = 0
            if task.status == "blocked":
                score += 8
            if task.due_date and task.due_date < today and task.status != "done":
                score += 7
            if (task.priority or "").lower() == "critical":
                score += 4
            elif (task.priority or "").lower() == "high":
                score += 2

            if focus_tokens:
                hay = (
                    f"{task.title} {task.description or ''} "
                    f"{phase_id_to_name.get(task.phase_id, '')}"
                ).lower()
                score += sum(1 for tok in focus_tokens if tok in hay)
            return score

        ranked = sorted(
            tasks,
            key=lambda t: (
                -_score(t),
                t.order or 0,
                t.created_at.timestamp() if t.created_at else 0.0,
            ),
        )
        selected = ranked[:max_tasks]
        selected.sort(
            key=lambda t: (
                t.order or 0,
                t.created_at.timestamp() if t.created_at else 0.0,
            )
        )
        return selected, max(0, len(tasks) - len(selected))

    def _build_plot_context_blocks(self, phases, tasks, phase_id_to_name, focus_text: str = ""):
        """Build reusable statistics/phases/tasks blocks for skill handlers."""
        from collections import Counter

        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(t.priority for t in tasks if t.priority)
        phase_task_counts = Counter(
            phase_id_to_name.get(t.phase_id, "Unassigned") for t in tasks
        )
        total_hours = sum(
            (t.ai_suggestions or {}).get("estimate_hours", 0) for t in tasks
        )
        done_count = status_counts.get("done", 0)
        completion_pct = round(done_count / len(tasks) * 100) if tasks else 0
        overdue = [
            t for t in tasks
            if t.due_date and t.due_date < date.today() and t.status != "done"
        ]
        blocked = [t for t in tasks if t.status == "blocked"]

        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())
        priority_parts = ", ".join(f"{count} {p}" for p, count in priority_counts.items())
        phase_parts = ", ".join(f"{name} ({count})" for name, count in phase_task_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By phase: {phase_parts}
- By priority: {priority_parts}
- Estimated hours: {round(total_hours)}h total
- Overdue: {len(overdue)} task{'s' if len(overdue) != 1 else ''}{' (' + ', '.join(t.title for t in overdue[:5]) + ')' if overdue else ''}
- Blocked: {len(blocked)} task{'s' if len(blocked) != 1 else ''}{' (' + ', '.join(t.title for t in blocked[:5]) + ')' if blocked else ''}"""

        phases_lines = []
        for p in phases:
            count = phase_task_counts.get(p.name, 0)
            phases_lines.append(f"- {p.name} ({count} tasks): {p.description or 'No description'}")
        phases_block = "PHASES:\n" + "\n".join(phases_lines)

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            phase_id_to_name,
            focus_text=focus_text,
        )
        tasks_lines = []
        for t in tasks_for_context:
            phase_name = phase_id_to_name.get(t.phase_id, "Unassigned")
            due = f", due {t.due_date}" if t.due_date else ""
            tasks_lines.append(f"- [{phase_name}] {t.title} ({t.status}, {t.priority or 'medium'}{due})")
        if omitted_count:
            tasks_lines.append(f"- ... {omitted_count} additional tasks omitted for brevity")
        tasks_block = "TASKS:\n" + "\n".join(tasks_lines)

        return statistics_block, phases_block, tasks_block

    async def _handle_progress_chat(
        self, plot, context_blocks, memory_context,
    ) -> dict:
        """Handle PROGRESS intent via ProgressAgent, return skill_result."""
        statistics_block, phases_block, tasks_block = context_blocks

        report = await self.progress_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            start_date=str(plot.start_date) if plot.start_date else "",
            target_date=str(plot.end_date) if plot.end_date else "",
            today=str(date.today()),
            phases_block=phases_block,
            tasks_block=tasks_block,
            statistics_block=statistics_block,
            memory_context=memory_context,
        )

        report_data = report.model_dump(mode="json")

        # Format as readable markdown for the chat bubble
        top_insights = report.insights[:3]
        insights_md = "\n".join(
            f"- **{i.title}** ({i.severity}): {i.detail}" for i in top_insights
        )
        content = (
            f"**Health: {report.health_label.replace('_', ' ').title()}** ({report.health_score}/100)\n\n"
            f"{report.summary}\n\n"
            f"### Top Insights\n{insights_md}"
        )

        return {
            "response_type": "skill_result",
            "content": content,
            "proposal": None,
            "clarification": None,
            "skill_result": {
                "skill": "progress",
                "data": report_data,
            },
        }

    async def _handle_research_chat(
        self, db, plot, tasks, phase_id_to_name, target_hint,
        memory_context,
        mcp_tools=None, mcp_tool_executor=None,
    ) -> dict:
        """Handle RESEARCH intent via ResearchAgent. Resolves target task by hint."""
        # Resolve target task
        match = SkillTargetResolver.resolve_task(target_hint, tasks) if target_hint else None

        if not match:
            # Clarification: ask user which task
            task_options = [
                {"label": t.title, "value": f"Break down the task: {t.title}"}
                for t in tasks[:8]
            ]
            return {
                "response_type": "clarification",
                "content": "Which task would you like me to research?",
                "proposal": None,
                "clarification": {
                    "question": "Which task should I break down?",
                    "options": task_options,
                },
            }

        task, confidence = match

        # Use already-loaded phase names instead of extra DB query
        phase_name = phase_id_to_name.get(task.phase_id, "Unassigned") if task.phase_id else "Unassigned"

        related_titles = [t.title for t in tasks if t.id != task.id]

        research = await self.research_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            task_title=task.title,
            task_description=task.description or "",
            task_phase=phase_name,
            task_priority=task.priority or "medium",
            related_tasks=related_titles,
            memory_context=memory_context,
            mcp_tools=mcp_tools,
            mcp_tool_executor=mcp_tool_executor,
        )

        research_data = research.model_dump(mode="json")

        # Format markdown
        subtasks_md = "\n".join(
            f"- **{s.title}** (~{s.estimate_hours}h): {s.description[:80]}..."
            if len(s.description) > 80 else f"- **{s.title}** (~{s.estimate_hours}h): {s.description}"
            for s in research.subtasks
        )
        recs_md = "\n".join(f"- {r}" for r in research.recommendations[:3])
        content = (
            f"### Research: {task.title}\n\n"
            f"{research.enhanced_description}\n\n"
            f"**Subtasks** ({research.estimated_total_hours}h total):\n{subtasks_md}\n\n"
            f"**Recommendations:**\n{recs_md}"
        )

        return {
            "response_type": "skill_result",
            "content": content,
            "proposal": None,
            "clarification": None,
            "skill_result": {
                "skill": "research",
                "task_id": str(task.id),
                "task_title": task.title,
                "data": research_data,
            },
        }

    async def _handle_review_chat(
        self, db, plot, tasks, target_hint, memory_context,
    ) -> dict:
        """Handle REVIEW intent via ReviewAgent. Resolves target artifact by hint."""
        import json as json_mod

        # Load all artifacts for this plot's tasks
        task_ids = [t.id for t in tasks]
        if not task_ids:
            return {
                "response_type": "read",
                "content": "This plot has no tasks yet, so there are no artifacts to review.",
                "proposal": None,
                "clarification": None,
            }

        result = await db.execute(
            select(Artifact).where(Artifact.task_id.in_(task_ids))
        )
        all_artifacts = result.scalars().all()

        if not all_artifacts:
            return {
                "response_type": "read",
                "content": "No artifacts have been generated yet. Generate some artifacts first, then I can review them.",
                "proposal": None,
                "clarification": None,
            }

        # Resolve target artifact
        match = SkillTargetResolver.resolve_artifact(target_hint, all_artifacts) if target_hint else None

        if not match:
            artifact_options = [
                {"label": a.title, "value": f"Review the artifact: {a.title}"}
                for a in all_artifacts[:8]
            ]
            return {
                "response_type": "clarification",
                "content": "Which artifact would you like me to review?",
                "proposal": None,
                "clarification": {
                    "question": "Which artifact should I review?",
                    "options": artifact_options,
                },
            }

        artifact, confidence = match

        # Get parent task
        task = next((t for t in tasks if t.id == artifact.task_id), None)
        task_title = task.title if task else "Unknown"
        task_desc = task.description if task else ""

        # Serialize content
        content_obj = artifact.content or {}
        if isinstance(content_obj, dict):
            content_str = json_mod.dumps(content_obj, indent=2)[:8000]
        else:
            content_str = str(content_obj)[:8000]

        acceptance_criteria = (task.ai_suggestions or {}).get("acceptance_criteria", []) if task else []

        review = await self.review_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            task_title=task_title,
            task_description=task_desc or "",
            artifact_title=artifact.title,
            artifact_type=artifact.artifact_type.value if hasattr(artifact.artifact_type, 'value') else str(artifact.artifact_type),
            artifact_content=content_str,
            acceptance_criteria=acceptance_criteria,
            memory_context=memory_context,
        )

        review_data = review.model_dump(mode="json")

        # Format markdown
        issues_md = "\n".join(
            f"- **{i.severity.upper()}**: {i.title} — {i.detail}"
            for i in review.issues[:5]
        )
        strengths_md = "\n".join(f"- {s}" for s in review.strengths[:3])
        content = (
            f"### Review: {artifact.title}\n\n"
            f"**Score: {review.score}/100** — {review.verdict.replace('_', ' ').title()}\n\n"
            f"{review.summary}\n\n"
        )
        if review.issues:
            content += f"**Issues:**\n{issues_md}\n\n"
        if review.strengths:
            content += f"**Strengths:**\n{strengths_md}"

        return {
            "response_type": "skill_result",
            "content": content,
            "proposal": None,
            "clarification": None,
            "skill_result": {
                "skill": "review",
                "artifact_id": str(artifact.id),
                "task_id": str(artifact.task_id),
                "task_title": task_title,
                "data": review_data,
            },
        }

    async def _handle_communicate_chat(
        self, plot, phases, tasks, phase_id_to_name, message,
        context_blocks, memory_context,
    ) -> dict:
        """Handle COMMUNICATE intent via CommunicationAgent."""
        # Infer communication type from the message
        msg_lower = message.lower()
        if "handoff" in msg_lower:
            comm_type = "handoff"
        elif "meeting" in msg_lower or "agenda" in msg_lower:
            comm_type = "meeting_agenda"
        elif "stakeholder" in msg_lower or "report" in msg_lower:
            comm_type = "stakeholder_report"
        elif "summary" in msg_lower or "summarize" in msg_lower:
            comm_type = "summary"
        else:
            comm_type = "status_update"

        statistics_block, phases_block, tasks_block = context_blocks

        # Recent activity
        recently_done = [t for t in tasks if t.status == "done"]
        recently_done.sort(key=lambda t: t.updated_at or t.created_at, reverse=True)
        activity_lines = [f"- Completed: {t.title}" for t in recently_done[:10]]
        recent_activity_block = "RECENT ACTIVITY:\n" + "\n".join(activity_lines) if activity_lines else ""

        comm = await self.communication_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            statistics_block=statistics_block,
            phases_block=phases_block,
            tasks_block=tasks_block,
            recent_activity_block=recent_activity_block,
            comm_type=comm_type,
            audience="stakeholders",
            instructions=message,
            memory_context=memory_context,
        )

        comm_data = comm.model_dump(mode="json")

        # Format markdown: the full communication content
        key_points_md = "\n".join(f"- {kp}" for kp in comm.key_points)
        content = (
            f"### {comm.title}\n\n"
            f"{comm.content}\n\n"
            f"---\n**Key Points:**\n{key_points_md}"
        )

        return {
            "response_type": "skill_result",
            "content": content,
            "proposal": None,
            "clarification": None,
            "skill_result": {
                "skill": "communicate",
                "data": comm_data,
            },
        }

    # =========================================================================
    # APPLY / REJECT PROPOSAL
    # =========================================================================

    async def apply_proposal(
        self,
        db: AsyncSession,
        plot_id,
        proposal: dict,
        accepted_indices: list[int] | None = None,
    ) -> dict:
        """
        Apply a proposal to the database.

        accepted_indices: indices into the unified change list
          [removed_0..N, modified_0..M, new_0..K]
          None = accept all.

        Returns diff dict.
        """
        # Load plot + phases + tasks
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        plot_phases = result.scalars().all()
        slug_to_phase_id = {p.slug: p.id for p in plot_phases}
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None

        result = await db.execute(
            select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()
        title_to_task = {t.title.lower().strip(): t for t in tasks}

        # Parse proposal
        removed_titles = proposal.get("removed_titles", [])
        modified_tasks_data = proposal.get("modified_tasks", [])
        new_tasks_data = proposal.get("new_tasks", [])

        # Build unified index: [removed_0..N, modified_0..M, new_0..K]
        total_changes = len(removed_titles) + len(modified_tasks_data) + len(new_tasks_data)

        if accepted_indices is not None:
            accepted_set = set(accepted_indices)
        else:
            accepted_set = set(range(total_changes))

        # Apply removals (soft-delete)
        removed_count = 0
        removed_tasks_result = []
        for i, title in enumerate(removed_titles):
            if i not in accepted_set:
                continue
            task = title_to_task.get(title.lower().strip())
            if task:
                removed_tasks_result.append({"id": str(task.id), "title": task.title})
                task.trashed_at = datetime.now(timezone.utc)
                removed_count += 1

        # Apply modifications
        modified_count = 0
        modified_tasks_result = []
        offset = len(removed_titles)
        for i, mod in enumerate(modified_tasks_data):
            if (offset + i) not in accepted_set:
                continue
            task = title_to_task.get(mod["original_title"].lower().strip())
            if task:
                task.title = mod["title"]
                task.description = mod["description"]
                mod_phase_id = slug_to_phase_id.get(mod["phase_slug"])
                if mod_phase_id is None and first_phase_id is not None:
                    mod_phase_id = first_phase_id
                task.phase_id = mod_phase_id
                suggestions = task.ai_suggestions or {}
                if mod.get("checklist"):
                    suggestions["checklist"] = mod["checklist"]
                if mod.get("acceptance_criteria"):
                    suggestions["acceptance_criteria"] = mod["acceptance_criteria"]
                task.ai_suggestions = suggestions
                from sqlalchemy.orm.attributes import flag_modified
                flag_modified(task, "ai_suggestions")
                modified_tasks_result.append({"id": str(task.id), "title": task.title})
                modified_count += 1

        # Apply new tasks
        added_count = 0
        added_tasks = []
        max_order = max((t.order or 0 for t in tasks), default=0)
        offset = len(removed_titles) + len(modified_tasks_data)
        for i, nc in enumerate(new_tasks_data):
            if (offset + i) not in accepted_set:
                continue
            max_order += 1
            nc_phase_id = slug_to_phase_id.get(nc["phase_slug"])
            if nc_phase_id is None and first_phase_id is not None:
                nc_phase_id = first_phase_id
            new_task = Task(
                title=nc["title"],
                description=nc["description"],
                status=_STATUS_MAP.get(nc.get("status", "todo"), "todo"),
                priority=_PRIORITY_MAP.get(nc.get("priority", "medium"), "medium"),
                phase_id=nc_phase_id,
                order=max_order,
                ai_generated=True,
                ai_suggestions={
                    "checklist": nc.get("checklist", []),
                    "acceptance_criteria": nc.get("acceptance_criteria", []),
                    "role": nc.get("role"),
                    "estimate_hours": nc.get("estimate_hours", 4.0),
                    "artifact_hints": nc.get("artifact_hints", []),
                },
                plot_id=plot_id,
                created_by_id=plot.created_by_id,
            )
            db.add(new_task)
            added_tasks.append({"task": new_task, "title": nc["title"]})
            added_count += 1

        # Update plot task count
        plot.total_tasks = (plot.total_tasks or 0) - removed_count + added_count

        await db.flush()

        added_tasks_result = [
            {"id": str(item["task"].id), "title": item["title"]}
            for item in added_tasks
        ]

        await db.commit()

        # Emit domain events for webhook dispatch
        plot_info = {"id": str(plot_id), "name": plot.name}
        events = []
        for item in added_tasks:
            t = item["task"]
            events.append({
                "event_type": "task.created", "plot_id": plot_id,
                "task_id": t.id, "user_id": plot.created_by_id,
                "payload": {"task": {"id": str(t.id), "title": t.title, "status": str(t.status)}, "plot": plot_info},
            })
        for item in modified_tasks_result:
            events.append({
                "event_type": "task.updated", "plot_id": plot_id,
                "user_id": plot.created_by_id,
                "payload": {"task": item, "plot": plot_info},
            })
        for item in removed_tasks_result:
            events.append({
                "event_type": "task.deleted", "plot_id": plot_id,
                "user_id": plot.created_by_id,
                "payload": {"task": item, "plot": plot_info},
            })
        try:
            await emit_events_batch(db, events)
        except Exception:
            logger.warning("[Engine] Failed to emit events for proposal apply", exc_info=True)

        logger.info(
            f"[Engine] Proposal applied to plot '{plot.name}': "
            f"+{added_count} ~{modified_count} -{removed_count}"
        )

        return {
            "added_count": added_count,
            "removed_count": removed_count,
            "modified_count": modified_count,
            "preserved_count": len(tasks) - removed_count,
            "change_type": proposal.get("change_type", "UNKNOWN"),
            "added_tasks": added_tasks_result,
            "modified_tasks": modified_tasks_result,
            "removed_tasks": removed_tasks_result,
        }

    # =========================================================================
    # THREAD TITLE GENERATION
    # =========================================================================

    async def generate_thread_title(self, db: AsyncSession, thread_id, user_id=None) -> str | None:
        """Generate a concise title for a thread based on the first user message.
        Only generates if thread.title is still None (won't overwrite user edits).
        Uses Haiku for speed and cost efficiency."""
        thread = await db.get(Thread, thread_id)
        if not thread or thread.title:
            return thread.title if thread else None

        result = await db.execute(
            select(Message)
            .where(Message.thread_id == thread_id, Message.role == MessageRole.USER)
            .order_by(Message.created_at)
            .limit(1)
        )
        first_msg = result.scalar_one_or_none()
        if not first_msg:
            return None

        from app.ai.client import fast_llm as _fast_llm
        with track_usage() as tracker:
            title = await _fast_llm.generate(
                system="Generate a concise 3-7 word title for this conversation. Return ONLY the title, no quotes or punctuation at the start/end.",
                user=first_msg.content[:500],
                max_tokens=50,
                temperature=TEMP_CLASSIFICATION,
            )
        title = title.strip().strip('"').strip("'")[:100]
        thread.title = title

        # Resolve plot_id from thread
        plot_id = thread.plot_id
        if not plot_id and thread.task_id:
            task = await db.get(Task, thread.task_id)
            plot_id = task.plot_id if task else None

        if user_id:
            await record_llm_usage(
                db, tracker=tracker,
                model=_fast_llm.model,
                provider=_fast_llm.provider,
                request_type="thread_title",
                user_id=user_id,
                plot_id=plot_id,
                thread_id=thread_id,
            )

        await db.commit()
        return title

    # =========================================================================
    # EXECUTIVE SUMMARY GENERATION
    # =========================================================================

    async def generate_executive_summary(
        self,
        db: AsyncSession,
        plot_id,
        user_id=None,
    ) -> str:
        """Generate a 2-3 paragraph executive summary for the Plan Brief.

        Combines plot metadata, phases, and task data into a strategic overview.
        Stores the result on plot.executive_summary and returns it.
        """
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        # If already generated and recent, return cached
        if plot.executive_summary:
            return plot.executive_summary

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        phases = result.scalars().all()

        result = await db.execute(
            select(Task)
            .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
            .order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build context
        phase_lines = []
        for p in phases:
            task_count = sum(1 for t in tasks if t.phase_id == p.id)
            done_count = sum(1 for t in tasks if t.phase_id == p.id and t.status == "done")
            phase_lines.append(f"- {p.name}: {task_count} tasks ({done_count} done). {p.description or ''}")

        total_done = sum(1 for t in tasks if t.status == "done")
        completion_pct = round(total_done / len(tasks) * 100) if tasks else 0

        context = f"""Plan: {plot.name}
Goal: {plot.goal or plot.description or 'N/A'}
Intent: {plot.intent or 'general'}
Duration: {plot.duration_days or 'ongoing'} days
Tasks: {len(tasks)} total, {total_done} completed ({completion_pct}%)
Phases:
{chr(10).join(phase_lines)}"""

        risks_text = ""
        if plot.risks:
            risk_lines = [f"- [{r.get('level', 'medium')}] {r.get('text', '')}" for r in plot.risks[:5]]
            risks_text = f"\nKey Risks:\n" + "\n".join(risk_lines)

        llm = LLMClient()
        with track_usage() as tracker:
            summary = await llm.generate(
                system="""You are a strategic planning consultant. Write a compelling 2-3 paragraph executive summary for a plan brief document.

The summary should:
1. Open with the strategic objective and approach
2. Describe the key phases and methodology
3. Close with expected outcomes and timeline

Write in a professional but engaging tone. Be specific about the plan's content, not generic.
Do NOT use markdown headers or bullet points — write flowing paragraphs.
Keep it under 250 words.""",
                user=f"{context}{risks_text}",
                max_tokens=1024,
                temperature=0.6,
            )

        summary = summary.strip()
        plot.executive_summary = summary

        if user_id:
            await record_llm_usage(
                db, tracker=tracker,
                model=llm.model,
                provider=llm.provider,
                request_type="executive_summary",
                user_id=user_id,
                plot_id=plot_id,
            )

        await db.commit()
        return summary

    # =========================================================================
    # INTERNAL HELPERS
    # =========================================================================

    async def _write_plot_to_db(
        self,
        db: AsyncSession,
        user_id,
        prompt: str,
        classification: Classification,
        phases,
        task_data_list: list[dict],
        dependencies: list[tuple[str, str]],
        sched_result: dict,
        validation,
        existing_plot_id=None,
        phase_id_map: dict[str, object] | None = None,
    ) -> Plot:
        """Write the complete generated plot to the database.

        If existing_plot_id is provided (SSE streaming path), updates the stub plot
        instead of creating a new row.

        If phase_id_map is provided, uses pre-generated UUIDs for Phase PKs
        (used by SSE streaming to send phase IDs before DB write).

        task_data_list contains the generated task data dicts to persist.
        """
        settings_json = {
            "classification": {
                "intent": classification.intent,
                "complexity": classification.complexity,
                "certainty": classification.certainty,
                "is_work": classification.is_work,
                "output_shape": classification.output_shape,
            },
            "assumptions": classification.assumptions,
        }

        if existing_plot_id:
            # Update the stub plot created at SSE start
            plot = await db.get(Plot, existing_plot_id)
            if not plot:
                raise ValueError(f"Stub plot {existing_plot_id} not found")
            plot.name = classification.title
            plot.description = classification.summary
            plot.goal = prompt
            plot.intent = classification.intent
            plot.status = "active"
            plot.start_date = sched_result.get("start_date")
            plot.end_date = sched_result.get("end_date")
            plot.duration_days = sched_result.get("duration_days")
            plot.plot_score = validation.score
            plot.ai_insights = validation.insights
            plot.risks = validation.risks
            plot.total_tasks = len(task_data_list)
            plot.completed_tasks = 0
            plot.settings = settings_json
            plot.tags = [classification.intent, classification.complexity]
            plot.icon = classification.icon or None
            await db.flush()
        else:
            # Create new plot (non-streaming path)
            plot = Plot(
                name=classification.title,
                slug=str(uuid.uuid4()),
                description=classification.summary,
                goal=prompt,
                intent=classification.intent,
                status="active",
                start_date=sched_result.get("start_date"),
                end_date=sched_result.get("end_date"),
                duration_days=sched_result.get("duration_days"),
                plot_score=validation.score,
                ai_insights=validation.insights,
                risks=validation.risks,
                is_public=False,
                is_template=False,
                total_tasks=len(task_data_list),
                completed_tasks=0,
                created_by_id=user_id,
                settings=settings_json,
                tags=[classification.intent, classification.complexity],
                icon=classification.icon or None,
            )
            db.add(plot)
            await db.flush()  # Get plot.id

        # Create Phase records and build slug→phase_id mapping (batch)
        phase_objects: list[Phase] = []
        for i, phase_def in enumerate(phases):
            pre_id = phase_id_map.get(phase_def.slug) if phase_id_map else None
            phase_kwargs = dict(
                plot_id=plot.id,
                name=phase_def.name,
                slug=phase_def.slug,
                color=phase_def.color,
                order=i,
                description=phase_def.description,
                created_by_id=user_id,
            )
            if pre_id:
                phase_kwargs["id"] = pre_id
            phase_obj = Phase(**phase_kwargs)
            db.add(phase_obj)
            phase_objects.append(phase_obj)

        if phase_id_map:
            # UUIDs are pre-generated (SSE streaming) — no flush needed
            slug_to_phase_id = {p.slug: phase_id_map[p.slug] for p in phase_objects}
        else:
            await db.flush()  # Single round-trip for all phases
            slug_to_phase_id = {p.slug: p.id for p in phase_objects}

        # Create all system properties (phase, status, priority, etc.)
        from app.services.system_properties import ensure_system_properties
        sys_props, option_maps = await ensure_system_properties(db, plot.id)
        phase_prop = sys_props["phase"]

        for i, phase_def in enumerate(phases):
            opt_id = slug_to_phase_id.get(phase_def.slug)
            opt = SelectOption(
                property_id=phase_prop.id,
                value=phase_def.slug,
                label=phase_def.name,
                color=phase_def.color,
                description=phase_def.description,
                order=i,
            )
            if opt_id:
                opt.id = opt_id
            db.add(opt)

        # Create Tasks (batch — single flush for all tasks)
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None
        temp_to_task: list[tuple[str, Task]] = []
        for td in task_data_list:
            phase_id = slug_to_phase_id.get(td.get("phase"))
            if phase_id is None and first_phase_id is not None:
                logger.warning(f"Task '{td['title']}' had unknown phase slug '{td.get('phase')}', assigned to first phase")
                phase_id = first_phase_id
            task = Task(
                title=td["title"],
                description=td["description"],
                status=_STATUS_MAP.get(td.get("status", "todo"), "todo"),
                priority=_PRIORITY_MAP.get(td.get("priority", "medium"), "medium"),
                phase_id=phase_id,
                order=td.get("order", 0),
                due_date=td.get("due_date"),
                ai_generated=True,
                ai_suggestions={
                    "checklist": td.get("checklist", []),
                    "acceptance_criteria": td.get("acceptance_criteria", []),
                    "role": td.get("role"),
                    "estimate_hours": td.get("estimate_hours"),
                    "artifact_hints": td.get("artifact_hints", []),
                },
                plot_id=plot.id,
                created_by_id=user_id,
            )
            db.add(task)
            temp_to_task.append((td["id"], task))

        await db.flush()  # Single round-trip for all tasks
        id_map: dict[str, object] = {tid: t.id for tid, t in temp_to_task}

        # Dual-write: create PropertyValues for phase, status, and priority per task
        # Use pre-built option maps from ensure_system_properties (zero extra queries)
        status_prop = sys_props.get("status")
        priority_prop = sys_props.get("priority")
        status_option_map = option_maps.get("status", {})
        priority_option_map = option_maps.get("priority", {})

        for td_id, task_obj in temp_to_task:
            if task_obj.phase_id:
                db.add(PropertyValue(
                    task_id=task_obj.id,
                    property_id=phase_prop.id,
                    value_option_id=task_obj.phase_id,
                ))

            if status_prop and task_obj.status:
                opt_id = status_option_map.get(task_obj.status)
                if opt_id:
                    db.add(PropertyValue(task_id=task_obj.id, property_id=status_prop.id, value_option_id=opt_id))

            if priority_prop and task_obj.priority:
                opt_id = priority_option_map.get(task_obj.priority)
                if opt_id:
                    db.add(PropertyValue(task_id=task_obj.id, property_id=priority_prop.id, value_option_id=opt_id))

        # Create TaskDependency records
        for task_temp_id, depends_on_temp_id in dependencies:
            real_task_id = id_map.get(task_temp_id)
            real_dep_id = id_map.get(depends_on_temp_id)
            if real_task_id and real_dep_id:
                dep = TaskDependency(
                    task_id=real_task_id,
                    depends_on_id=real_dep_id,
                )
                db.add(dep)

        # Generate context-aware views from classification
        plot.views = generate_views(classification, phases)

        logger.info(
            f"[Engine] Pre-commit: plot={plot.id}, phases={len(phase_objects)}, "
            f"tasks={len(temp_to_task)}, deps={len(dependencies)}"
        )
        try:
            await db.commit()
        except Exception as e:
            logger.error(
                f"[Engine] DB commit failed for plot {plot.id}: {type(e).__name__}: {e}",
                exc_info=True,
            )
            await db.rollback()
            raise ValueError(
                f"Failed to save plot: {type(e).__name__}. "
                f"{len(task_data_list)} tasks, {len(phases)} phases."
            ) from e
        await db.refresh(plot)

        # Emit domain events for webhook dispatch
        plot_info = {"id": str(plot.id), "name": plot.name}
        try:
            await emit_events_batch(db, [
                {
                    "event_type": "task.created",
                    "plot_id": plot.id,
                    "task_id": task_obj.id,
                    "user_id": user_id,
                    "payload": {
                        "task": {"id": str(task_obj.id), "title": task_obj.title, "status": str(task_obj.status)},
                        "plot": plot_info,
                    },
                }
                for _, task_obj in temp_to_task
            ])
        except Exception:
            logger.warning("[Engine] Failed to emit events for generated tasks", exc_info=True)

        return plot

    def _resolve_title(self, dep_title: str, title_to_id: dict[str, str]) -> str | None:
        """Fuzzy-match a dependency title to a task ID."""
        key = dep_title.lower().strip()

        # Exact match
        if key in title_to_id:
            return title_to_id[key]

        # Partial match
        for known_title, task_id in title_to_id.items():
            if key in known_title or known_title in key:
                return task_id

        return None

    # =========================================================================
    # PROGRESS INSIGHTS
    # =========================================================================

    async def get_progress_insights(
        self,
        db: AsyncSession,
        plot_id,
        user_id,
    ) -> dict:
        """Generate progress insights for a plot."""
        from collections import Counter
        from app.services.agent_memory import get_memory_context

        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        phases = result.scalars().all()
        phase_id_to_name = {p.id: p.name for p in phases}

        result = await db.execute(
            select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build context blocks (reuse pattern from _handle_read)
        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(t.priority for t in tasks if t.priority)
        phase_task_counts = Counter(
            phase_id_to_name.get(t.phase_id, "Unassigned") for t in tasks
        )
        total_hours = sum(
            (t.ai_suggestions or {}).get("estimate_hours", 0) for t in tasks
        )
        done_count = status_counts.get("done", 0)
        completion_pct = round(done_count / len(tasks) * 100) if tasks else 0
        overdue = [
            t for t in tasks
            if t.due_date and t.due_date < date.today() and t.status != "done"
        ]
        blocked = [t for t in tasks if t.status == "blocked"]

        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())
        priority_parts = ", ".join(f"{count} {p}" for p, count in priority_counts.items())
        phase_parts = ", ".join(f"{name} ({count})" for name, count in phase_task_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By phase: {phase_parts}
- By priority: {priority_parts}
- Estimated hours: {round(total_hours)}h total
- Overdue: {len(overdue)} task{'s' if len(overdue) != 1 else ''}{' (' + ', '.join(t.title for t in overdue[:5]) + ')' if overdue else ''}
- Blocked: {len(blocked)} task{'s' if len(blocked) != 1 else ''}{' (' + ', '.join(t.title for t in blocked[:5]) + ')' if blocked else ''}"""

        phases_lines = []
        for p in phases:
            count = phase_task_counts.get(p.name, 0)
            phases_lines.append(f"- {p.name} ({count} tasks): {p.description or 'No description'}")
        phases_block = "PHASES:\n" + "\n".join(phases_lines)

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            phase_id_to_name,
        )
        tasks_lines = []
        for t in tasks_for_context:
            phase_name = phase_id_to_name.get(t.phase_id, "Unassigned")
            due = f", due {t.due_date}" if t.due_date else ""
            tasks_lines.append(f"- [{phase_name}] {t.title} ({t.status}, {t.priority or 'medium'}{due})")
        if omitted_count:
            tasks_lines.append(f"- ... {omitted_count} additional tasks omitted for brevity")
        tasks_block = "TASKS:\n" + "\n".join(tasks_lines)

        memory_context = await get_memory_context(db, user_id, plot_id)

        with track_usage() as tracker:
            report = await self.progress_agent.run(
                plot_title=plot.name,
                plot_description=plot.description or "",
                start_date=str(plot.start_date) if plot.start_date else "",
                target_date=str(plot.end_date) if plot.end_date else "",
                today=str(date.today()),
                phases_block=phases_block,
                tasks_block=tasks_block,
                statistics_block=statistics_block,
                memory_context=memory_context,
            )

        await record_llm_usage(
            db, tracker=tracker,
            model=self.progress_agent.llm.model,
            provider=self.progress_agent.llm.provider,
            request_type="progress_insights",
            user_id=user_id, plot_id=plot_id,
        )

        return report.model_dump(mode="json")

    # =========================================================================
    # RESEARCH TASK
    # =========================================================================

    async def research_task(
        self,
        db: AsyncSession,
        task_id,
        user_id,
    ) -> dict:
        """Research and enrich a vague task with detailed subtasks."""
        from app.services.agent_memory import get_memory_context

        task = await db.get(Task, task_id)
        if not task:
            raise ValueError(f"Task {task_id} not found")

        plot = await db.get(Plot, task.plot_id)
        if not plot:
            raise ValueError(f"Plot {task.plot_id} not found")

        # Get phase name
        phase_name = "Unassigned"
        if task.phase_id:
            phase = await db.get(Phase, task.phase_id)
            if phase:
                phase_name = phase.name

        # Get related tasks
        result = await db.execute(
            select(Task).where(
                Task.plot_id == task.plot_id,
                Task.trashed_at.is_(None),
                Task.id != task.id,
            ).order_by(Task.order)
        )
        related = result.scalars().all()
        related_titles = [t.title for t in related]

        # MCP tools
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        memory_context = await get_memory_context(db, user_id, task.plot_id)

        with track_usage() as tracker:
            research = await self.research_agent.run(
                plot_title=plot.name,
                plot_description=plot.description or "",
                task_title=task.title,
                task_description=task.description or "",
                task_phase=phase_name,
                task_priority=task.priority or "medium",
                related_tasks=related_titles,
                memory_context=memory_context,
                mcp_tools=mcp_tool_defs if mcp_tools else None,
                mcp_tool_executor=_mcp_executor if mcp_tools else None,
            )

        await record_llm_usage(
            db, tracker=tracker,
            model=self.research_agent.llm.model,
            provider=self.research_agent.llm.provider,
            request_type="research_task",
            user_id=user_id, plot_id=task.plot_id, task_id=task_id,
        )

        return research.model_dump(mode="json")

    # =========================================================================
    # REVIEW ARTIFACT
    # =========================================================================

    async def review_artifact(
        self,
        db: AsyncSession,
        artifact_id,
        user_id,
    ) -> dict:
        """Review an artifact for quality and completeness."""
        import json as json_mod
        from app.services.agent_memory import get_memory_context

        artifact = await db.get(Artifact, artifact_id)
        if not artifact:
            raise ValueError(f"Artifact {artifact_id} not found")

        task = await db.get(Task, artifact.task_id)
        if not task:
            raise ValueError(f"Task {artifact.task_id} not found")

        plot = await db.get(Plot, task.plot_id)
        if not plot:
            raise ValueError(f"Plot {task.plot_id} not found")

        # Serialize artifact content to readable string
        content = artifact.content or {}
        if isinstance(content, dict):
            content_str = json_mod.dumps(content, indent=2)[:8000]
        else:
            content_str = str(content)[:8000]

        # Get acceptance criteria from ai_suggestions
        acceptance_criteria = (task.ai_suggestions or {}).get("acceptance_criteria", [])

        memory_context = await get_memory_context(db, user_id, task.plot_id)

        with track_usage() as tracker:
            review = await self.review_agent.run(
                plot_title=plot.name,
                plot_description=plot.description or "",
                task_title=task.title,
                task_description=task.description or "",
                artifact_title=artifact.title,
                artifact_type=artifact.artifact_type.value if hasattr(artifact.artifact_type, 'value') else str(artifact.artifact_type),
                artifact_content=content_str,
                acceptance_criteria=acceptance_criteria,
                memory_context=memory_context,
            )

        await record_llm_usage(
            db, tracker=tracker,
            model=self.review_agent.llm.model,
            provider=self.review_agent.llm.provider,
            request_type="review_artifact",
            user_id=user_id, plot_id=task.plot_id, task_id=task.id,
        )

        return review.model_dump(mode="json")

    # =========================================================================
    # COMMUNICATE
    # =========================================================================

    async def generate_communication(
        self,
        db: AsyncSession,
        plot_id,
        user_id,
        comm_type: str,
        audience: str = "stakeholders",
        instructions: str = "",
    ) -> dict:
        """Draft a communication based on plot state."""
        from collections import Counter
        from app.services.agent_memory import get_memory_context

        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plot_id == plot_id).order_by(Phase.order)
        )
        phases = result.scalars().all()
        phase_id_to_name = {p.id: p.name for p in phases}

        result = await db.execute(
            select(Task).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Statistics block
        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(t.priority for t in tasks if t.priority)
        phase_task_counts = Counter(
            phase_id_to_name.get(t.phase_id, "Unassigned") for t in tasks
        )
        done_count = status_counts.get("done", 0)
        completion_pct = round(done_count / len(tasks) * 100) if tasks else 0

        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By priority: {', '.join(f'{count} {p}' for p, count in priority_counts.items())}"""

        phases_lines = [f"- {p.name}: {p.description or 'No description'}" for p in phases]
        phases_block = "PHASES:\n" + "\n".join(phases_lines)

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            phase_id_to_name,
            focus_text=instructions,
        )
        tasks_lines = []
        for t in tasks_for_context:
            phase_name = phase_id_to_name.get(t.phase_id, "Unassigned")
            tasks_lines.append(f"- [{phase_name}] {t.title} ({t.status})")
        if omitted_count:
            tasks_lines.append(f"- ... {omitted_count} additional tasks omitted for brevity")
        tasks_block = "TASKS:\n" + "\n".join(tasks_lines)

        # Recent activity (last 10 completed tasks)
        recently_done = [t for t in tasks if t.status == "done"]
        recently_done.sort(key=lambda t: t.updated_at or t.created_at, reverse=True)
        activity_lines = [f"- Completed: {t.title}" for t in recently_done[:10]]
        recent_activity_block = "RECENT ACTIVITY:\n" + "\n".join(activity_lines) if activity_lines else ""

        memory_context = await get_memory_context(db, user_id, plot_id)

        with track_usage() as tracker:
            comm = await self.communication_agent.run(
                plot_title=plot.name,
                plot_description=plot.description or "",
                statistics_block=statistics_block,
                phases_block=phases_block,
                tasks_block=tasks_block,
                recent_activity_block=recent_activity_block,
                comm_type=comm_type,
                audience=audience,
                instructions=instructions,
                memory_context=memory_context,
            )

        await record_llm_usage(
            db, tracker=tracker,
            model=self.communication_agent.llm.model,
            provider=self.communication_agent.llm.provider,
            request_type="communication",
            user_id=user_id, plot_id=plot_id,
        )

        return comm.model_dump(mode="json")
