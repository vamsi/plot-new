"""
Decomposition Engine
====================
Orchestrates agents and writes results to the database
using your existing SQLAlchemy models.
"""

import logging
import uuid
from datetime import date

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.plan import Plan
from app.models.phase import Phase
from app.models.card import Card, CardDependency
from app.models.attachment import Attachment
from app.models.thread import Thread, Message
from app.models.enum import CardStatus, CardPriority, AttachmentType, MessageRole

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
    "todo": CardStatus.TODO,
    "in_progress": CardStatus.IN_PROGRESS,
    "done": CardStatus.DONE,
    "blocked": CardStatus.BLOCKED,
    "cancelled": CardStatus.CANCELLED,
}

_PRIORITY_MAP = {
    "critical": CardPriority.CRITICAL,
    "high": CardPriority.HIGH,
    "medium": CardPriority.MEDIUM,
    "low": CardPriority.LOW,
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
        pass
    return None


class DecompositionEngine:
    """
    Single entry point for all AI operations.

    Methods:
        generate_plan()     → Full plan from prompt
        update_plan()       → Surgical update to existing plan
        generate_attachment() → On-demand deliverable for a card
        chat()              → Contextual conversation on a card thread
    """

    def __init__(self):
        self.router = RouterAgent()
        self.planner = PlannerAgent()
        self.scheduler = SchedulerAgent()
        self.validator = ValidatorAgent()
        self.surgeon = SurgeonAgent()
        self.attachment_gen = AttachmentGenAgent()
        self.chat_agent = ChatAgent()

    # =========================================================================
    # GENERATE PLAN
    # =========================================================================

    async def generate_plan(
        self,
        db: AsyncSession,
        workspace_id,
        user_id,
        prompt: str,
        team_size: int | None = None,
        target_date: str | None = None,
        budget: float | None = None,
        currency: str = "USD",
        complexity: str | None = None,
        intent: str | None = None,
        card_target: int | None = None,
    ) -> Plan:
        """
        Generate a complete plan from a natural language prompt.

        Pipeline: Router → Architect → Enricher → Scheduler → Validator → DB Write

        If complexity and intent are provided, skips Router agent to save tokens.

        Returns the created Plan SQLAlchemy object with cards loaded.
        """
        # ── Step 1: Classify ──
        logger.info(f"[Engine] Generating plan for: {prompt[:80]}...")

        if complexity and intent:
            # Build synthetic classification from pre-selected values
            default_cards, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
            final_card_target = card_target or default_cards
            inferred_shape = infer_output_shape(intent, prompt, complexity)

            classification = Classification(
                intent=intent,
                complexity=complexity,
                certainty="high",
                time_horizon_days=compute_time_horizon(complexity, target_date),
                is_work=intent not in ("personal", "learn"),
                card_target=final_card_target,
                group_target=default_groups,
                title=prompt[:100],
                summary=prompt[:200],
                assumptions=[],
                output_shape=inferred_shape,
            )
            logger.info(f"[Engine] Using pre-selected: intent={intent}, complexity={complexity}, shape={inferred_shape}, cards={final_card_target}")
        else:
            classification = await self.router.run(
                prompt=prompt,
                team_size=team_size,
                target_date=target_date,
            )

        # ── Step 2: Plan (single-pass: phases + detailed cards) ──
        planner_result = await self.planner.run(prompt=prompt, classification=classification)

        # ── Build title→ID map for dependency resolution ──
        title_to_id: dict[str, str] = {}
        card_data_list: list[dict] = []

        for ec in planner_result.cards:
            card_id = str(uuid.uuid4())
            title_to_id[ec.title.lower().strip()] = card_id

            card_data_list.append({
                "id": card_id,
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
        dependencies: list[tuple[str, str]] = []  # (card_id, depends_on_id)
        for cd in card_data_list:
            for dep_title in cd["blocked_by_titles"]:
                dep_id = self._resolve_title(dep_title, title_to_id)
                if dep_id and dep_id != cd["id"]:
                    dependencies.append((cd["id"], dep_id))

        # ── Step 4: Schedule ──
        estimates = {cd["id"]: cd["estimate_hours"] for cd in card_data_list}
        plan_start = date.fromisoformat(target_date) if target_date else date.today()
        # If target_date is specified, it's the END date — start from today
        if target_date:
            plan_start = date.today()

        shape_spec = get_shape_spec(classification.output_shape)
        sched_result = await self.scheduler.run(
            card_ids=[cd["id"] for cd in card_data_list],
            estimates=estimates,
            dependencies=dependencies,
            plan_start=plan_start,
            is_work=classification.is_work,
            scheduler_mode=shape_spec.scheduler_mode,
        )

        # Apply schedule to card data
        for cd in card_data_list:
            sched = sched_result["schedule"].get(cd["id"], {})
            cd["start_day"] = sched.get("start_day")
            cd["end_day"] = sched.get("end_day")
            cd["due_date"] = sched.get("due_date")

        # Mark critical path
        cp_set = set(sched_result["critical_path"])
        for cd in card_data_list:
            if cd["id"] in cp_set:
                if "critical-path" not in cd["tags"]:
                    cd["tags"].append("critical-path")

        # ── Step 3: Validate ──
        validation = await self.validator.run(
            cards=card_data_list,
            phases=[p.model_dump() for p in planner_result.phases],
            classification=classification,
            dag_issues=sched_result.get("dag_issues", []),
            output_shape=classification.output_shape,
        )

        # ── Step 4: Write to Database ──
        plan = await self._write_plan_to_db(
            db=db,
            workspace_id=workspace_id,
            user_id=user_id,
            prompt=prompt,
            classification=classification,
            phases=planner_result.phases,
            card_data_list=card_data_list,
            dependencies=dependencies,
            sched_result=sched_result,
            validation=validation,
            budget=budget,
            currency=currency,
        )

        logger.info(
            f"[Engine] Plan '{plan.name}' created: {plan.total_cards} cards, "
            f"score={plan.plan_score}, duration={plan.duration_days}d"
        )
        return plan

    # =========================================================================
    # UPDATE PLAN
    # =========================================================================

    async def update_plan(
        self,
        db: AsyncSession,
        plan_id,
        instruction: str,
    ) -> dict:
        """
        Surgically update an existing plan.

        Returns:
            {
                "added_count": int,
                "removed_count": int,
                "modified_count": int,
                "preserved_count": int,
                "change_type": str,
            }
        """
        # Load plan + cards + phases
        plan = await db.get(Plan, plan_id)
        if not plan:
            raise ValueError(f"Plan {plan_id} not found")

        result = await db.execute(
            select(Phase).where(Phase.plan_id == plan_id).order_by(Phase.order)
        )
        plan_phases = result.scalars().all()
        phase_id_to_slug = {p.id: p.slug for p in plan_phases}
        slug_to_phase_id = {p.slug: p.id for p in plan_phases}

        result = await db.execute(
            select(Card).where(Card.plan_id == plan_id).order_by(Card.order)
        )
        cards = result.scalars().all()

        # Build card data for surgeon (uses slugs — surgeon works with slugs)
        existing = []
        for c in cards:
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

        phase_names = [p.slug for p in plan_phases]

        # Run surgeon
        surgeon_result = await self.surgeon.run(
            plan_title=plan.name,
            phase_names=phase_names,
            existing_cards=existing,
            instruction=instruction,
        )

        # Apply changes to DB
        title_to_card = {c.title.lower().strip(): c for c in cards}

        # Track changes for response
        added_cards = []
        modified_cards = []
        removed_cards = []

        # Remove cards
        removed_count = 0
        for title in surgeon_result["removed_titles"]:
            card = title_to_card.get(title.lower().strip())
            if card:
                removed_cards.append({"id": str(card.id), "title": card.title})
                await db.delete(card)
                removed_count += 1

        # Modify cards
        modified_count = 0
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None
        for mod in surgeon_result["modified"]:
            card = title_to_card.get(mod.original_title.lower().strip())
            if card:
                card.title = mod.title
                card.description = mod.description
                mod_phase_id = slug_to_phase_id.get(mod.phase_slug)
                if mod_phase_id is None and first_phase_id is not None:
                    logger.warning(f"Modified card '{mod.title}' had unknown phase slug '{mod.phase_slug}', assigned to first phase")
                    mod_phase_id = first_phase_id
                card.phase_id = mod_phase_id
                card.tags = mod.tags
                suggestions = card.ai_suggestions or {}
                suggestions["checklist"] = [item.model_dump() for item in mod.checklist]
                suggestions["acceptance_criteria"] = mod.acceptance_criteria
                card.ai_suggestions = suggestions
                modified_cards.append({"id": str(card.id), "title": card.title})
                modified_count += 1

        # Add new cards
        added_count = 0
        max_order = max((c.order or 0 for c in cards), default=0)
        for nc in surgeon_result["new_cards"]:
            max_order += 1
            nc_phase_id = slug_to_phase_id.get(nc.phase_slug)
            if nc_phase_id is None and first_phase_id is not None:
                logger.warning(f"New card '{nc.title}' had unknown phase slug '{nc.phase_slug}', assigned to first phase")
                nc_phase_id = first_phase_id
            new_card = Card(
                title=nc.title,
                description=nc.description,
                status=_STATUS_MAP.get(nc.status, CardStatus.TODO),
                priority=_PRIORITY_MAP.get(nc.priority, CardPriority.MEDIUM),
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
                plan_id=plan_id,
                created_by_id=plan.created_by_id,
            )
            db.add(new_card)
            added_cards.append({"card": new_card, "title": nc.title})
            added_count += 1

        # Update plan card count
        plan.total_cards = (plan.total_cards or 0) - removed_count + added_count

        # Flush to get IDs for new cards
        await db.flush()

        # Build added_cards list with IDs now available
        added_cards_result = [
            {"id": str(item["card"].id), "title": item["title"]}
            for item in added_cards
        ]

        await db.commit()

        logger.info(
            f"[Engine] Plan '{plan.name}' updated: "
            f"+{added_count} ~{modified_count} -{removed_count} "
            f"={len(surgeon_result['preserved_titles'])}"
        )

        return {
            "added_count": added_count,
            "removed_count": removed_count,
            "modified_count": modified_count,
            "preserved_count": len(surgeon_result["preserved_titles"]),
            "change_type": surgeon_result["change_type"],
            "added_cards": added_cards_result,
            "modified_cards": modified_cards,
            "removed_cards": removed_cards,
        }

    # =========================================================================
    # GENERATE ATTACHMENT
    # =========================================================================

    async def generate_attachment(
        self,
        db: AsyncSession,
        card_id,
        user_id,
        attachment_type: str,
        attachment_title: str,
    ) -> Attachment:
        """Generate an attachment for a card and save to DB."""
        # Load card + plan
        card = await db.get(Card, card_id)
        if not card:
            raise ValueError(f"Card {card_id} not found")

        plan = await db.get(Plan, card.plan_id)

        # Get neighboring cards for context (same phase)
        neighbor_filter = [Card.plan_id == card.plan_id, Card.id != card_id]
        if card.phase_id:
            neighbor_filter.append(Card.phase_id == card.phase_id)
        result = await db.execute(
            select(Card)
            .where(*neighbor_filter)
            .order_by(Card.order)
            .limit(10)
        )
        neighbors = result.scalars().all()
        # Get phase name for display
        phase_name = ""
        if card.phase_id:
            phase_obj = await db.get(Phase, card.phase_id)
            phase_name = phase_obj.name if phase_obj else ""
        neighbor_titles = [f"[{phase_name}] {n.title}" for n in neighbors]

        suggestions = card.ai_suggestions or {}

        # Generate with token tracking
        with track_usage() as tracker:
            content = await self.attachment_gen.run(
                plan_title=plan.name if plan else "Unknown Plan",
                plan_description=plan.description if plan else "",
                card_title=card.title,
                card_description=card.description or "",
                acceptance_criteria=suggestions.get("acceptance_criteria", []),
                neighbor_cards=neighbor_titles,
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
            description=f"AI-generated {attachment_type} for: {card.title}",
            attachment_type=_ATTACHMENT_TYPE_MAP.get(attachment_type, AttachmentType.CUSTOM),
            content=content,
            preview_content=preview,
            type_label=config["label"],
            type_color=config["color"],
            icon=config["icon"],
            is_generated=True,
            is_suggested=False,
            card_id=card_id,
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
                extra_data={"card_id": str(card_id)},
            )
            db.add(usage_record)

        await db.flush()
        await db.commit()
        await db.refresh(attachment)

        logger.info(
            f"[Engine] Attachment '{attachment_title}' created for card '{card.title}' "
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
        # Load thread + card + plan
        thread = await db.get(Thread, thread_id)
        if not thread:
            raise ValueError(f"Thread {thread_id} not found")

        result = await db.execute(
            select(Card).options(selectinload(Card.phase)).where(Card.id == thread.card_id)
        )
        card = result.scalar_one_or_none()
        plan = await db.get(Plan, card.plan_id) if card else None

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

        # Get related cards
        related = []
        if card:
            related_filter = [Card.plan_id == card.plan_id, Card.id != card.id]
            if card.phase_id:
                related_filter.append(Card.phase_id == card.phase_id)
            result = await db.execute(
                select(Card)
                .where(*related_filter)
                .order_by(Card.order)
                .limit(8)
            )
            related = [f"{r.title} ({r.status.value})" for r in result.scalars().all()]

        suggestions = card.ai_suggestions or {} if card else {}

        # Phase already eager-loaded on card
        card_phase_name = card.phase.name if card and card.phase else ""

        # Get existing attachments for context
        attachment_titles = []
        if card:
            att_result = await db.execute(
                select(Attachment).where(Attachment.card_id == card.id).limit(10)
            )
            attachment_titles = [a.title for a in att_result.scalars().all()]

        # Generate structured response with token tracking
        with track_usage() as tracker:
            chat_result = await self.chat_agent.run(
                plan_title=plan.name if plan else "Unknown",
                plan_description=plan.description if plan else "",
                card_title=card.title if card else "Unknown",
                card_description=card.description if card else "",
                card_status=card.status.value if card and card.status else "todo",
                card_priority=card.priority.value if card and card.priority else "medium",
                card_phase=card_phase_name,
                checklist=suggestions.get("checklist", []),
                related_cards=related,
                conversation_history=history,
                user_message=message,
                due_date=str(card.due_date) if card and card.due_date else "",
                estimate_hours=suggestions.get("estimate_hours"),
                role=suggestions.get("role", ""),
                acceptance_criteria=suggestions.get("acceptance_criteria"),
                attachments=attachment_titles,
            )

        response_text = chat_result["message"]
        actions = chat_result.get("actions", [])

        # Execute actions on the card (may include generate_attachment which also tracks)
        executed_actions = []
        if card and actions:
            for action_data in actions:
                try:
                    result_info = await self._execute_chat_action(
                        db, card, plan, action_data, user_id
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
        card: Card,
        plan: Plan | None,
        action_data: dict,
        user_id,
    ) -> dict | None:
        """Execute a single chat action on a card. Returns action result or None."""
        action = action_data.get("action", "")
        params = action_data.get("params", {})

        if action == "update_status":
            new_status_str = params.get("status", "")
            new_status = _STATUS_MAP.get(new_status_str)
            if not new_status:
                return None
            old_status = card.status.value
            card.status = new_status
            card.is_done = new_status == CardStatus.DONE
            # Update plan completed_cards count
            if plan and card.is_done and old_status != "done":
                plan.completed_cards = (plan.completed_cards or 0) + 1
            elif plan and not card.is_done and old_status == "done":
                plan.completed_cards = max(0, (plan.completed_cards or 0) - 1)
            return {"action": "update_status", "old": old_status, "new": new_status_str}

        elif action == "update_priority":
            new_priority_str = params.get("priority", "")
            new_priority = _PRIORITY_MAP.get(new_priority_str)
            if not new_priority:
                return None
            old_priority = card.priority.value
            card.priority = new_priority
            return {"action": "update_priority", "old": old_priority, "new": new_priority_str}

        elif action == "toggle_checklist_item":
            index = params.get("index")
            if index is None:
                return None
            suggestions = card.ai_suggestions or {}
            checklist = suggestions.get("checklist", [])
            if 0 <= index < len(checklist):
                checklist[index]["checked"] = not checklist[index].get("checked", False)
                suggestions["checklist"] = checklist
                card.ai_suggestions = suggestions
                from sqlalchemy.orm.attributes import flag_modified
                flag_modified(card, "ai_suggestions")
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
            suggestions = card.ai_suggestions or {}
            checklist = suggestions.get("checklist", [])
            checklist.append({"title": title, "checked": False})
            suggestions["checklist"] = checklist
            card.ai_suggestions = suggestions
            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(card, "ai_suggestions")
            return {"action": "add_checklist_item", "title": title}

        elif action == "update_description":
            new_desc = params.get("description", "").strip()
            if not new_desc:
                return None
            card.description = new_desc
            return {"action": "update_description"}

        elif action == "generate_attachment":
            att_type = params.get("attachment_type", "document")
            att_title = params.get("title", "Generated Document")
            try:
                attachment = await self.generate_attachment(
                    db=db,
                    card_id=card.id,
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
                old_date = str(card.due_date) if card.due_date else None
                card.due_date = new_date
                return {"action": "update_due_date", "old": old_date, "new": due_date_str}
            except ValueError:
                return None

        return None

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

    async def _write_plan_to_db(
        self,
        db: AsyncSession,
        workspace_id,
        user_id,
        prompt: str,
        classification: Classification,
        phases,
        card_data_list: list[dict],
        dependencies: list[tuple[str, str]],
        sched_result: dict,
        validation,
        budget: float | None,
        currency: str,
        existing_plan_id=None,
        phase_id_map: dict[str, object] | None = None,
    ) -> Plan:
        """Write the complete generated plan to the database.

        If existing_plan_id is provided (SSE streaming path), updates the stub plan
        instead of creating a new row.

        If phase_id_map is provided, uses pre-generated UUIDs for Phase PKs
        (used by SSE streaming to send phase IDs before DB write).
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

        if existing_plan_id:
            # Update the stub plan created at SSE start
            plan = await db.get(Plan, existing_plan_id)
            if not plan:
                raise ValueError(f"Stub plan {existing_plan_id} not found")
            plan.name = classification.title
            plan.description = classification.summary
            plan.goal = prompt
            plan.intent = classification.intent
            plan.status = "active"
            plan.total_budget = budget
            plan.currency = currency
            plan.start_date = sched_result.get("start_date")
            plan.end_date = sched_result.get("end_date")
            plan.duration_days = sched_result.get("duration_days")
            plan.plan_score = validation.score
            plan.ai_insights = validation.insights
            plan.risks = validation.risks
            plan.total_cards = len(card_data_list)
            plan.completed_cards = 0
            plan.settings = settings_json
            plan.tags = [classification.intent, classification.complexity]
            plan.icon = classification.icon or None
            await db.flush()
        else:
            # Create new plan (non-streaming path)
            plan = Plan(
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
                plan_score=validation.score,
                ai_insights=validation.insights,
                risks=validation.risks,
                is_public=False,
                is_template=False,
                total_cards=len(card_data_list),
                completed_cards=0,
                workspace_id=workspace_id,
                created_by_id=user_id,
                settings=settings_json,
                tags=[classification.intent, classification.complexity],
                icon=classification.icon or None,
            )
            db.add(plan)
            await db.flush()  # Get plan.id

        # Create Phase records and build slug→phase_id mapping (batch)
        phase_objects: list[Phase] = []
        for i, phase_def in enumerate(phases):
            pre_id = phase_id_map.get(phase_def.slug) if phase_id_map else None
            phase_kwargs = dict(
                plan_id=plan.id,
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

        # Create Cards (batch — single flush for all cards)
        first_phase_id = slug_to_phase_id[next(iter(slug_to_phase_id))] if slug_to_phase_id else None
        temp_to_card: list[tuple[str, Card]] = []
        for cd in card_data_list:
            phase_id = slug_to_phase_id.get(cd.get("phase"))
            if phase_id is None and first_phase_id is not None:
                logger.warning(f"Card '{cd['title']}' had unknown phase slug '{cd.get('phase')}', assigned to first phase")
                phase_id = first_phase_id
            card = Card(
                title=cd["title"],
                description=cd["description"],
                status=_STATUS_MAP.get(cd.get("status", "todo"), CardStatus.TODO),
                priority=_PRIORITY_MAP.get(cd.get("priority", "medium"), CardPriority.MEDIUM),
                phase_id=phase_id,
                order=cd.get("order", 0),
                start_day=cd.get("start_day"),
                end_day=cd.get("end_day"),
                due_date=cd.get("due_date"),
                budget=None,
                ai_generated=True,
                ai_suggestions={
                    "checklist": cd.get("checklist", []),
                    "acceptance_criteria": cd.get("acceptance_criteria", []),
                    "role": cd.get("role"),
                    "estimate_hours": cd.get("estimate_hours"),
                    "attachment_hints": cd.get("attachment_hints", []),
                },
                tags=cd.get("tags", []),
                plan_id=plan.id,
                created_by_id=user_id,
            )
            db.add(card)
            temp_to_card.append((cd["id"], card))

        await db.flush()  # Single round-trip for all cards
        id_map: dict[str, object] = {tid: c.id for tid, c in temp_to_card}

        # Create CardDependency records
        for card_temp_id, depends_on_temp_id in dependencies:
            real_card_id = id_map.get(card_temp_id)
            real_dep_id = id_map.get(depends_on_temp_id)
            if real_card_id and real_dep_id:
                dep = CardDependency(
                    card_id=real_card_id,
                    depends_on_id=real_dep_id,
                )
                db.add(dep)

        # Generate context-aware views from classification
        plan.views = generate_views(classification, phases)

        await db.commit()
        await db.refresh(plan)
        return plan

    def _resolve_title(self, dep_title: str, title_to_id: dict[str, str]) -> str | None:
        """Fuzzy-match a dependency title to a card ID."""
        key = dep_title.lower().strip()

        # Exact match
        if key in title_to_id:
            return title_to_id[key]

        # Partial match
        for known_title, card_id in title_to_id.items():
            if key in known_title or known_title in key:
                return card_id

        return None
