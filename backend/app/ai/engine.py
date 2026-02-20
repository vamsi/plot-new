"""
Decomposition Engine
====================
Orchestrates agents and writes results to the database
using your existing SQLAlchemy models.
"""

import logging
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.plot import Plot
from app.models.phase import Phase
from app.models.task import Task, TaskDependency
from app.models.attachment import Attachment
from app.models.thread import Thread, Message
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.enum import TaskStatus, TaskPriority, AttachmentType, MessageRole, PropertyType

from app.ai.client import LLMClient, track_usage
from app.models.llm import LLMUsage
from app.ai.agents import (
    RouterAgent,
    PlannerAgent,
    SchedulerAgent,
    ValidatorAgent,
    SurgeonAgent,
    AttachmentGenAgent,
    ChatAgent,
    PlotIntentRouter,
    PlotReadAgent,
    UnifiedSurgeonAgent,
)
from app.ai.schemas import Classification
from app.ai.shapes import get_shape_spec, infer_output_shape
from app.ai.views import generate_views
from app.ai.config import COMPLEXITY_TARGETS, compute_time_horizon, TEMP_CLASSIFICATION

logger = logging.getLogger("app.ai.engine")


# =============================================================================
# STATUS/PRIORITY MAPPING
# =============================================================================

_STATUS_MAP = {
    "todo": TaskStatus.TODO,
    "in_progress": TaskStatus.IN_PROGRESS,
    "done": TaskStatus.DONE,
    "blocked": TaskStatus.BLOCKED,
    "cancelled": TaskStatus.CANCELLED,
}

_PRIORITY_MAP = {
    "critical": TaskPriority.CRITICAL,
    "high": TaskPriority.HIGH,
    "medium": TaskPriority.MEDIUM,
    "low": TaskPriority.LOW,
}

_ATTACHMENT_TYPE_MAP = {
    "spreadsheet": AttachmentType.SPREADSHEET,
    "document": AttachmentType.DOCUMENT,
    "checklist": AttachmentType.CHECKLIST,
    "email": AttachmentType.EMAIL,
    "visual": AttachmentType.VISUAL,
    "code": AttachmentType.CODE,
    "custom": AttachmentType.CUSTOM,
}


def _build_preview(attachment_type: str, content: dict) -> dict | None:
    """Extract lightweight preview data from full attachment content for grid display."""
    try:
        if attachment_type == "spreadsheet":
            headers = content.get("headers", [])
            rows = content.get("rows", [])
            return {
                "headers": headers[:4],
                "rows": [r[:4] for r in rows[:3]],
                "total_rows": len(rows),
            }
        elif attachment_type == "checklist":
            items = content.get("items", [])
            return {
                "items": items[:4],
                "total_items": len(items),
                "checked_count": sum(1 for i in items if i.get("checked")),
            }
        elif attachment_type == "document":
            sections = content.get("sections", [])
            preview_sections = []
            for s in sections[:2]:
                preview_sections.append({
                    "heading": s.get("heading", ""),
                    "content": (s.get("content", "") or "")[:200],
                })
            return {"sections": preview_sections, "total_sections": len(sections)}
        elif attachment_type == "email":
            return {
                "subject": content.get("subject", ""),
                "to": content.get("to", ""),
                "body_preview": (content.get("body", "") or "")[:150],
            }
        elif attachment_type == "code":
            code_content = content.get("content", "")
            lines = code_content.split("\n") if code_content else []
            return {
                "filename": content.get("filename", ""),
                "language": content.get("language", ""),
                "preview_lines": lines[:5],
                "total_lines": len(lines),
            }
        elif attachment_type == "visual":
            return {
                "description": (content.get("description", "") or "")[:200],
                "layout": content.get("layout", ""),
                "element_count": len(content.get("elements", [])),
            }
    except Exception:
        logger.debug("Failed to build attachment preview for type=%s", attachment_type)
    return None


class DecompositionEngine:
    """
    Single entry point for all AI operations.

    Methods:
        generate_plot()     → Full plot from prompt
        update_plot()       → Surgical update to existing plot
        generate_attachment() → On-demand deliverable for a task
        chat()              → Contextual conversation on a task thread
    """

    def __init__(self):
        self.router = RouterAgent()
        self.planner = PlannerAgent()
        self.scheduler = SchedulerAgent()
        self.validator = ValidatorAgent()
        self.surgeon = SurgeonAgent()
        self.attachment_gen = AttachmentGenAgent()
        self.chat_agent = ChatAgent()
        self.intent_router = PlotIntentRouter()
        self.read_agent = PlotReadAgent()
        self.unified_surgeon = UnifiedSurgeonAgent()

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
        budget: float | None = None,
        currency: str = "USD",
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
        planner_result = await self.planner.run(prompt=prompt, classification=classification)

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
                "tags": ec.tags,
                "estimate_hours": ec.estimate_hours,
                "blocked_by_titles": ec.blocked_by_titles,
                "checklist": [item.model_dump() for item in ec.checklist],
                "acceptance_criteria": ec.acceptance_criteria,
                "role": ec.role,
                "attachment_hints": [h.model_dump() for h in ec.attachment_hints],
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
            td["start_day"] = sched.get("start_day")
            td["end_day"] = sched.get("end_day")
            td["due_date"] = sched.get("due_date")

        # Mark critical path
        cp_set = set(sched_result["critical_path"])
        for td in task_data_list:
            if td["id"] in cp_set:
                if "critical-path" not in td["tags"]:
                    td["tags"].append("critical-path")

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
            budget=budget,
            currency=currency,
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

        # Build task data for surgeon (uses slugs — surgeon works with slugs)
        existing = []
        for c in tasks:
            suggestions = c.ai_suggestions or {}
            existing.append({
                "id": str(c.id),
                "title": c.title,
                "description": c.description,
                "phase": phase_id_to_slug.get(c.phase_id) if c.phase_id else None,
                "tags": c.tags or [],
                "status": c.status.value if c.status else "todo",
                "priority": c.priority.value if c.priority else "medium",
            })

        phase_names = [p.slug for p in plot_phases]

        # Run surgeon
        surgeon_result = await self.surgeon.run(
            plot_title=plot.name,
            phase_names=phase_names,
            existing_tasks=existing,
            instruction=instruction,
        )

        # Apply changes to DB
        title_to_task = {c.title.lower().strip(): c for c in tasks}

        # Track changes for response
        added_tasks = []
        modified_tasks = []
        removed_tasks = []

        # Remove tasks (soft-delete)
        removed_count = 0
        for title in surgeon_result["removed_titles"]:
            task = title_to_task.get(title.lower().strip())
            if task:
                removed_tasks.append({"id": str(task.id), "title": task.title})
                task.trashed_at = datetime.now(timezone.utc)
                removed_count += 1

        # Modify tasks
        modified_count = 0
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None
        for mod in surgeon_result["modified"]:
            task = title_to_task.get(mod.original_title.lower().strip())
            if task:
                task.title = mod.title
                task.description = mod.description
                mod_phase_id = slug_to_phase_id.get(mod.phase_slug)
                if mod_phase_id is None and first_phase_id is not None:
                    logger.warning(f"Modified task '{mod.title}' had unknown phase slug '{mod.phase_slug}', assigned to first phase")
                    mod_phase_id = first_phase_id
                task.phase_id = mod_phase_id
                task.tags = mod.tags
                suggestions = task.ai_suggestions or {}
                suggestions["checklist"] = [item.model_dump() for item in mod.checklist]
                suggestions["acceptance_criteria"] = mod.acceptance_criteria
                task.ai_suggestions = suggestions
                modified_tasks.append({"id": str(task.id), "title": task.title})
                modified_count += 1

        # Add new tasks
        added_count = 0
        max_order = max((c.order or 0 for c in tasks), default=0)
        for nc in surgeon_result["new_tasks"]:
            max_order += 1
            nc_phase_id = slug_to_phase_id.get(nc.phase_slug)
            if nc_phase_id is None and first_phase_id is not None:
                logger.warning(f"New task '{nc.title}' had unknown phase slug '{nc.phase_slug}', assigned to first phase")
                nc_phase_id = first_phase_id
            new_task = Task(
                title=nc.title,
                description=nc.description,
                status=_STATUS_MAP.get(nc.status, TaskStatus.TODO),
                priority=_PRIORITY_MAP.get(nc.priority, TaskPriority.MEDIUM),
                phase_id=nc_phase_id,
                order=max_order,
                tags=nc.tags,
                ai_generated=True,
                ai_suggestions={
                    "checklist": [item.model_dump() for item in nc.checklist],
                    "acceptance_criteria": nc.acceptance_criteria,
                    "role": nc.role,
                    "estimate_hours": nc.estimate_hours,
                    "attachment_hints": [h.model_dump() for h in nc.attachment_hints],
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

        logger.info(
            f"[Engine] Plot '{plot.name}' updated: "
            f"+{added_count} ~{modified_count} -{removed_count} "
            f"={len(surgeon_result['preserved_titles'])}"
        )

        return {
            "added_count": added_count,
            "removed_count": removed_count,
            "modified_count": modified_count,
            "preserved_count": len(surgeon_result["preserved_titles"]),
            "change_type": surgeon_result["change_type"],
            "added_tasks": added_tasks_result,
            "modified_tasks": modified_tasks,
            "removed_tasks": removed_tasks,
        }

    # =========================================================================
    # GENERATE ATTACHMENT
    # =========================================================================

    async def generate_attachment(
        self,
        db: AsyncSession,
        task_id,
        user_id,
        attachment_type: str,
        attachment_title: str,
    ) -> Attachment:
        """Generate an attachment for a task and save to DB."""
        # Load task + plot
        task = await db.get(Task, task_id)
        if not task:
            raise ValueError(f"Task {task_id} not found")

        plot = await db.get(Plot, task.plot_id)

        # Get neighboring tasks for context (same phase)
        neighbor_filter = [Task.plot_id == task.plot_id, Task.id != task_id, Task.trashed_at.is_(None)]
        if task.phase_id:
            neighbor_filter.append(Task.phase_id == task.phase_id)
        result = await db.execute(
            select(Task)
            .where(*neighbor_filter)
            .order_by(Task.order)
            .limit(10)
        )
        neighbors = result.scalars().all()
        # Get phase name for display
        phase_name = ""
        if task.phase_id:
            phase_obj = await db.get(Phase, task.phase_id)
            phase_name = phase_obj.name if phase_obj else ""
        neighbor_titles = [f"[{phase_name}] {n.title}" for n in neighbors]

        suggestions = task.ai_suggestions or {}

        # Generate with token tracking
        with track_usage() as tracker:
            content = await self.attachment_gen.run(
                plot_title=plot.name if plot else "Unknown Plot",
                plot_description=plot.description if plot else "",
                task_title=task.title,
                task_description=task.description or "",
                acceptance_criteria=suggestions.get("acceptance_criteria", []),
                neighbor_tasks=neighbor_titles,
                attachment_type=attachment_type,
                attachment_title=attachment_title,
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
        config = type_config.get(attachment_type, {"label": "Custom", "color": "#6B7280", "icon": "file"})

        # Build lightweight preview for grid display
        preview = _build_preview(attachment_type, content)

        # Write to DB
        attachment = Attachment(
            title=attachment_title,
            description=f"AI-generated {attachment_type} for: {task.title}",
            attachment_type=_ATTACHMENT_TYPE_MAP.get(attachment_type, AttachmentType.CUSTOM),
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
        db.add(attachment)

        # Persist token usage record
        if tracker.total_tokens > 0:
            usage_record = LLMUsage(
                model=self.attachment_gen.llm.model,
                provider=self.attachment_gen.llm.provider,
                input_tokens=tracker.total_input,
                output_tokens=tracker.total_output,
                total_tokens=tracker.total_tokens,
                request_type="attachment",
                user_id=user_id,
                extra_data={"task_id": str(task_id)},
            )
            db.add(usage_record)

        await db.flush()
        await db.commit()
        await db.refresh(attachment)

        logger.info(
            f"[Engine] Attachment '{attachment_title}' created for task '{task.title}' "
            f"({tracker.total_tokens} tokens)"
        )
        return attachment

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

        # Load conversation history
        result = await db.execute(
            select(Message)
            .where(Message.thread_id == thread_id)
            .order_by(Message.created_at)
        )
        existing_messages = result.scalars().all()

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
            related = [f"{r.title} ({r.status.value})" for r in result.scalars().all()]

        suggestions = task.ai_suggestions or {} if task else {}

        # Phase already eager-loaded on task
        task_phase_name = task.phase.name if task and task.phase else ""

        # Get existing attachments for context
        attachment_titles = []
        if task:
            att_result = await db.execute(
                select(Attachment).where(Attachment.task_id == task.id).limit(10)
            )
            attachment_titles = [a.title for a in att_result.scalars().all()]

        # Discover available integration tools for this plot
        integration_prompt_block = ""
        integration_tools = []
        try:
            from app.services.integration_ai_bridge import (
                get_available_integration_tools,
                build_integration_prompt_block,
            )
            if plot:
                integration_tools = await get_available_integration_tools(
                    db, plot.id, user_id
                )
                integration_prompt_block = build_integration_prompt_block(integration_tools)
        except Exception as e:
            logger.warning(f"[Engine] Failed to load integration tools: {e}")

        # Generate structured response with token tracking
        with track_usage() as tracker:
            chat_result = await self.chat_agent.run(
                plot_title=plot.name if plot else "Unknown",
                plot_description=plot.description if plot else "",
                task_title=task.title if task else "Unknown",
                task_description=task.description if task else "",
                task_status=task.status.value if task and task.status else "todo",
                task_priority=task.priority.value if task and task.priority else "medium",
                task_phase=task_phase_name,
                checklist=suggestions.get("checklist", []),
                related_tasks=related,
                conversation_history=history,
                user_message=message,
                due_date=str(task.due_date) if task and task.due_date else "",
                estimate_hours=suggestions.get("estimate_hours"),
                role=suggestions.get("role", ""),
                acceptance_criteria=suggestions.get("acceptance_criteria"),
                attachments=attachment_titles,
                integration_prompt_block=integration_prompt_block,
            )

        response_text = chat_result["message"]
        actions = chat_result.get("actions", [])

        # Execute actions on the task (may include generate_attachment which also tracks)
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
        if tracker.total_tokens > 0:
            usage_record = LLMUsage(
                model=self.chat_agent.llm.model,
                provider=self.chat_agent.llm.provider,
                input_tokens=tracker.total_input,
                output_tokens=tracker.total_output,
                total_tokens=tracker.total_tokens,
                request_type="chat",
                user_id=user_id,
                thread_id=thread_id,
            )
            db.add(usage_record)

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
            old_status = task.status.value
            task.status = new_status
            task.is_done = new_status == TaskStatus.DONE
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
            old_priority = task.priority.value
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

        elif action == "generate_attachment":
            att_type = params.get("attachment_type", "document")
            att_title = params.get("title", "Generated Document")
            try:
                attachment = await self.generate_attachment(
                    db=db,
                    task_id=task.id,
                    user_id=user_id,
                    attachment_type=att_type,
                    attachment_title=att_title,
                )
                return {
                    "action": "generate_attachment",
                    "attachment_id": str(attachment.id),
                    "title": att_title,
                    "type": att_type,
                }
            except Exception as e:
                logger.warning(f"[Engine] Attachment generation failed in chat action: {e}")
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

        elif action.startswith("integration."):
            # Handle integration actions: "integration.{provider}.{action_key}"
            try:
                return await self._execute_integration_action(
                    db, task, plot, action, params, user_id
                )
            except Exception as e:
                logger.warning(f"[Engine] Integration action failed: {action} — {e}")
                return None

        return None

    async def _execute_integration_action(
        self,
        db: AsyncSession,
        task: Task,
        plot: Plot | None,
        action: str,
        params: dict,
        user_id,
    ) -> dict | None:
        """Execute an integration action triggered by AI chat.

        action format: "integration.{provider_slug}.{action_key}"
        """
        parts = action.split(".")
        if len(parts) != 3:
            return None

        _, provider_slug, action_key = parts

        from app.services.integration_ai_bridge import get_available_integration_tools
        from app.services.integration_dispatcher import execute_integration_action
        from app.models.integration_instance import IntegrationInstance
        from app.models.integration_provider import IntegrationProvider
        from app.models.domain_event import DomainEvent

        if not plot:
            return None

        # Find the matching tool to get instance_id
        tools = await get_available_integration_tools(db, plot.id, user_id)
        matching_tool = None
        for tool in tools:
            if tool["provider_slug"] == provider_slug and tool["action_key"] == action_key:
                matching_tool = tool
                break

        if not matching_tool:
            return None

        # Load instance + provider
        instance = await db.get(IntegrationInstance, matching_tool["instance_id"])
        if not instance:
            return None

        result = await db.execute(
            select(IntegrationProvider).where(IntegrationProvider.id == instance.provider_id)
        )
        provider = result.scalar_one_or_none()
        if not provider:
            return None

        # Reload instance with credential
        from sqlalchemy.orm import selectinload
        result = await db.execute(
            select(IntegrationInstance)
            .options(selectinload(IntegrationInstance.credential))
            .where(IntegrationInstance.id == instance.id)
        )
        instance = result.scalar_one()

        # Create a domain event for the AI-triggered action
        event = DomainEvent(
            event_type=f"ai.integration.{provider_slug}.{action_key}",
            plot_id=plot.id,
            task_id=task.id,
            user_id=user_id,
            payload={
                "source": "ai_chat",
                "task": {"id": str(task.id), "title": task.title, "status": str(task.status)},
                "plot": {"id": str(plot.id), "name": plot.name},
                "params": params,
            },
        )
        db.add(event)
        await db.flush()

        await execute_integration_action(
            db, instance, provider, action_key, params, event
        )

        return {
            "action": action,
            "provider": provider_slug,
            "action_key": action_key,
            "params": params,
            "status": "triggered",
        }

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

        # Load conversation history
        result = await db.execute(
            select(Message)
            .where(Message.thread_id == thread_id)
            .order_by(Message.created_at)
        )
        existing_messages = result.scalars().all()
        history = [
            {"role": m.role.value if hasattr(m.role, 'value') else m.role, "content": m.content}
            for m in existing_messages
        ]

        # Step 1: Intent classification
        phase_names = [p.name for p in plot_phases]
        intent_result = await self.intent_router.run(
            plot_title=plot.name,
            total_tasks=len(tasks),
            phase_names=phase_names,
            user_message=message,
        )

        # Step 2: Route based on intent
        if intent_result.intent == "AMBIGUOUS" or intent_result.confidence < 0.7:
            return self._handle_clarification(intent_result, message)

        if intent_result.intent == "READ":
            content = await self._handle_read(
                plot, plot_phases, tasks, phase_id_to_slug, phase_id_to_name,
                history, message,
            )
            return {
                "response_type": "read",
                "content": content,
                "proposal": None,
                "clarification": None,
            }

        # MODIFY
        proposal = await self._handle_modify(
            plot, plot_phases, tasks, phase_id_to_slug, phase_id_to_name,
            phase_slugs, slug_to_phase_id, message,
        )
        return {
            "response_type": "proposal",
            "content": proposal["summary"],
            "proposal": proposal,
            "clarification": None,
        }

    async def _handle_read(
        self, plot, phases, tasks, phase_id_to_slug, phase_id_to_name,
        history, message,
    ) -> str:
        """Build pre-computed context and call PlotReadAgent."""
        from collections import Counter

        # Pre-computed statistics
        status_counts = Counter(
            t.status.value if hasattr(t.status, 'value') else t.status
            for t in tasks
        )
        priority_counts = Counter(
            t.priority.value if hasattr(t.priority, 'value') else t.priority
            for t in tasks if t.priority
        )
        phase_task_counts = Counter(
            phase_id_to_name.get(t.phase_id, "Unassigned")
            for t in tasks
        )
        total_hours = sum(
            (t.ai_suggestions or {}).get("estimate_hours", 0) for t in tasks
        )
        done_count = status_counts.get("done", 0)
        completion_pct = round(done_count / len(tasks) * 100) if tasks else 0

        overdue = [
            t for t in tasks
            if t.due_date and t.due_date < date.today()
            and (t.status.value if hasattr(t.status, 'value') else t.status) != "done"
        ]
        blocked = [
            t for t in tasks
            if (t.status.value if hasattr(t.status, 'value') else t.status) == "blocked"
        ]

        # Build statistics block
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

        # Build phases block
        phases_lines = []
        for p in phases:
            count = phase_task_counts.get(p.name, 0)
            phases_lines.append(f"- {p.name} ({count} tasks): {p.description or 'No description'}")
        phases_block = "PHASES:\n" + "\n".join(phases_lines)

        # Build tasks block (compact)
        tasks_lines = []
        for t in tasks:
            phase_name = phase_id_to_name.get(t.phase_id, "Unassigned")
            status = t.status.value if hasattr(t.status, 'value') else t.status
            priority = t.priority.value if hasattr(t.priority, 'value') else (t.priority or "medium")
            tasks_lines.append(f"- [{phase_name}] {t.title} ({status}, {priority})")
        tasks_block = "TASKS (compact):\n" + "\n".join(tasks_lines)

        return await self.read_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            statistics_block=statistics_block,
            phases_block=phases_block,
            tasks_block=tasks_block,
            conversation_history=history,
            user_message=message,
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
                task.tags = mod.get("tags", [])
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
                status=_STATUS_MAP.get(nc.get("status", "todo"), TaskStatus.TODO),
                priority=_PRIORITY_MAP.get(nc.get("priority", "medium"), TaskPriority.MEDIUM),
                phase_id=nc_phase_id,
                order=max_order,
                tags=nc.get("tags", []),
                ai_generated=True,
                ai_suggestions={
                    "checklist": nc.get("checklist", []),
                    "acceptance_criteria": nc.get("acceptance_criteria", []),
                    "role": nc.get("role"),
                    "estimate_hours": nc.get("estimate_hours", 4.0),
                    "attachment_hints": nc.get("attachment_hints", []),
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

    async def generate_thread_title(self, db: AsyncSession, thread_id) -> str | None:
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

        llm = LLMClient()
        title = await llm.generate(
            system="Generate a concise 3-7 word title for this conversation. Return ONLY the title, no quotes or punctuation at the start/end.",
            user=first_msg.content[:500],
            max_tokens=50,
            temperature=TEMP_CLASSIFICATION,
        )
        title = title.strip().strip('"').strip("'")[:100]
        thread.title = title
        await db.commit()
        return title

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
        budget: float | None,
        currency: str,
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
            plot.total_budget = budget
            plot.currency = currency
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
                total_budget=budget,
                currency=currency,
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

        # Dual-write: create Phase PropertyDefinition + SelectOptions
        phase_prop = PropertyDefinition(
            plot_id=plot.id,
            name="Phase",
            slug="phase",
            property_type=PropertyType.SELECT,
            is_system=True,
            system_key="phase",
            order=0,
        )
        db.add(phase_prop)
        await db.flush()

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

        await db.flush()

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
                status=_STATUS_MAP.get(td.get("status", "todo"), TaskStatus.TODO),
                priority=_PRIORITY_MAP.get(td.get("priority", "medium"), TaskPriority.MEDIUM),
                phase_id=phase_id,
                order=td.get("order", 0),
                start_day=td.get("start_day"),
                end_day=td.get("end_day"),
                due_date=td.get("due_date"),
                budget=None,
                ai_generated=True,
                ai_suggestions={
                    "checklist": td.get("checklist", []),
                    "acceptance_criteria": td.get("acceptance_criteria", []),
                    "role": td.get("role"),
                    "estimate_hours": td.get("estimate_hours"),
                    "attachment_hints": td.get("attachment_hints", []),
                },
                tags=td.get("tags", []),
                plot_id=plot.id,
                created_by_id=user_id,
            )
            db.add(task)
            temp_to_task.append((td["id"], task))

        await db.flush()  # Single round-trip for all tasks
        id_map: dict[str, object] = {tid: t.id for tid, t in temp_to_task}

        # Dual-write: create PropertyValue per task for phase assignment
        for td_id, task_obj in temp_to_task:
            if task_obj.phase_id:
                pv = PropertyValue(
                    task_id=task_obj.id,
                    property_id=phase_prop.id,
                    value_option_id=task_obj.phase_id,
                )
                db.add(pv)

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
