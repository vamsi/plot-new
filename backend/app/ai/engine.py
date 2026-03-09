"""
Decomposition Engine
====================
Orchestrates agents and writes results to the database
using your existing SQLAlchemy models.
"""

import logging
import re
import uuid
from datetime import date, datetime
from app.models.base import utcnow

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.plot import Plot
from app.models.task import Task, TaskDependency
from app.models.artifact import Artifact
from app.models.thread import Thread, Message
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.models.enum import ArtifactType, MessageRole, PropertyType

from app.services.events import emit_events_batch
from app.services.key_generator import generate_plot_key, next_task_sequence
from app.blocks import block_registry
from app.ai.client import LLMClient, llm, track_usage, record_llm_usage, UsageTracker, _current_tracker
from app.ai.mcp import mcp_manager
from app.ai.mcp.tools import mcp_tools_to_anthropic
from app.ai.agents import (
    RouterAgent,
    PlannerAgent,
    SchedulerAgent,
    ValidatorAgent,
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
from app.ai.shapes import get_shape_spec, infer_output_shape, infer_generation_depth, derive_depth_from_settings
from app.ai.views import generate_views
from app.ai.config import COMPLEXITY_TARGETS, MAX_CONTEXT_TASKS, compute_time_horizon, TEMP_CLASSIFICATION

logger = logging.getLogger("app.ai.engine")


# =============================================================================
# STATUS/PRIORITY MAPPING
# =============================================================================

_STATUS_MAP = {
    "todo": "todo",
    "in_progress": "in_progress",
    "review": "review",
    "done": "done",
    "cancelled": "cancelled",
}

from app.services.system_properties import PRIORITY_MAP as _PRIORITY_MAP

_ARTIFACT_TYPE_MAP = {
    "spreadsheet": ArtifactType.SPREADSHEET,
    "document": ArtifactType.DOCUMENT,
    "checklist": ArtifactType.CHECKLIST,
    "email": ArtifactType.EMAIL,
    "visual": ArtifactType.VISUAL,
    "code": ArtifactType.CODE,
    "custom": ArtifactType.CUSTOM,
}


def _resolve_artifact_type_enum(type_key: str) -> ArtifactType:
    """Resolve artifact type string to ArtifactType enum via registry, with fallback."""
    block = block_registry.get_artifact_type(type_key)
    if block and block.enum_value:
        return _ARTIFACT_TYPE_MAP.get(block.enum_value, ArtifactType.CUSTOM)
    return _ARTIFACT_TYPE_MAP.get(type_key, ArtifactType.CUSTOM)


# =============================================================================
# CUSTOM PROPERTY HELPERS
# =============================================================================

_PROPERTY_TYPE_MAP = {
    "text": PropertyType.TEXT,
    "number": PropertyType.NUMBER,
    "select": PropertyType.SELECT,
    "date": PropertyType.DATE,
    "checkbox": PropertyType.CHECKBOX,
    "url": PropertyType.URL,
}

_SELECT_OPTION_COLORS = [
    "#3b82f6", "#22c55e", "#f97316", "#ef4444", "#8b5cf6",
    "#ec4899", "#14b8a6", "#eab308", "#6366f1", "#06b6d4",
]

_SYSTEM_PROPERTY_KEYS = {"status", "priority", "due_date", "assigned_to"}
_SYSTEM_PROPERTY_SLUGS = {"status", "priority", "due-date", "assigned-to"}

# Eager-load options needed for _get_task_priority() to access property_values → option + definition
from app.lib.eager_loading import TASK_WITH_PROPERTIES as _TASK_PV_OPTIONS


from app.services.system_properties import extract_priority as _get_task_priority


def _normalize_property_slug(raw_slug) -> str:
    """Normalize any slug-like value to URL-safe lowercase-hyphen format."""
    slug = re.sub(r"[^a-z0-9]+", "-", str(raw_slug or "").lower()).strip("-")
    return slug


def _normalize_property_type(raw_type) -> str:
    """Normalize property type values from str/enum variants."""
    if hasattr(raw_type, "value"):
        return str(raw_type.value).lower().strip()
    ptype = str(raw_type or "").lower().strip()
    if "." in ptype:
        ptype = ptype.split(".")[-1]
    return ptype


def _coerce_checkbox_value(raw_val):
    """Coerce bool-like values safely. Raises ValueError for ambiguous strings."""
    if isinstance(raw_val, bool):
        return raw_val
    if isinstance(raw_val, (int, float)):
        return bool(raw_val)
    if isinstance(raw_val, str):
        normalized = raw_val.strip().lower()
        if normalized in {"true", "1", "yes", "y", "on"}:
            return True
        if normalized in {"false", "0", "no", "n", "off"}:
            return False
    raise ValueError(f"Invalid checkbox value: {raw_val!r}")


def _build_custom_properties_block(prop_defs) -> str:
    """Format custom property definitions into a prompt-friendly string."""
    if not prop_defs:
        return "No custom properties defined yet."
    lines = ["EXISTING CUSTOM PROPERTIES:"]
    for pd in prop_defs:
        # Handle both schema objects and ORM objects
        name = pd.name if hasattr(pd, "name") else pd.get("name", "")
        slug = pd.slug if hasattr(pd, "slug") else pd.get("slug", "")
        raw_ptype = pd.property_type if hasattr(pd, "property_type") else pd.get("property_type", "")
        ptype = _normalize_property_type(raw_ptype)
        line = f"- {name} (slug: {slug}, type: {ptype})"
        # Add options for select types
        options = getattr(pd, "options", None)
        if options:
            if isinstance(options, list) and options:
                first = options[0]
                if hasattr(first, "label"):
                    # ORM SelectOption objects
                    labels = [o.label for o in options]
                elif isinstance(first, str):
                    labels = options
                else:
                    labels = []
                if labels:
                    line += f" options: [{', '.join(labels)}]"
        lines.append(line)
    return "\n".join(lines)


async def _create_custom_property_defs(
    db,
    plot_id,
    custom_properties,
    start_order,
    existing_slugs=None,
):
    """Batch-create custom PropertyDefinitions + SelectOptions in 1 flush.

    Returns (slug_to_propdef, slug_to_option_map) dicts for value lookups.
    """
    slug_to_propdef = {}
    slug_to_option_map = {}
    existing_slugs_norm = {
        _normalize_property_slug(slug)
        for slug in (existing_slugs or set())
        if _normalize_property_slug(slug)
    }
    seen_slugs = set(existing_slugs_norm)

    valid_props = []
    for cp in custom_properties[:8]:  # Hard cap at 8
        raw_slug = cp.slug if hasattr(cp, "slug") else cp.get("slug", "")
        slug = _normalize_property_slug(raw_slug)
        raw_ptype = cp.property_type if hasattr(cp, "property_type") else cp.get("property_type", "")
        ptype_str = _normalize_property_type(raw_ptype)
        raw_name = cp.name if hasattr(cp, "name") else cp.get("name", "")
        options = cp.options if hasattr(cp, "options") else cp.get("options", [])

        if not slug:
            continue
        if slug in seen_slugs or slug in _SYSTEM_PROPERTY_SLUGS or slug in _SYSTEM_PROPERTY_KEYS:
            continue
        prop_type = _PROPERTY_TYPE_MAP.get(ptype_str)
        if not prop_type:
            continue

        option_labels = []
        seen_labels = set()
        for opt in options or []:
            label = str(opt or "").strip()
            if not label:
                continue
            key = label.lower()
            if key in seen_labels:
                continue
            seen_labels.add(key)
            option_labels.append(label)
        if ptype_str == "select" and not option_labels:
            continue

        name = str(raw_name or "").strip() or slug.replace("-", " ").title()
        seen_slugs.add(slug)
        valid_props.append((name, slug, ptype_str, prop_type, option_labels))

    if not valid_props:
        return slug_to_propdef, slug_to_option_map

    # Batch-add all PropertyDefinitions (in-memory)
    pd_objects = []
    for i, (name, slug, ptype_str, prop_type, options) in enumerate(valid_props):
        pd = PropertyDefinition(
            id=uuid.uuid4(),
            plot_id=plot_id,
            name=name,
            slug=slug,
            property_type=prop_type,
            is_system=False,
            order=start_order + i,
        )
        db.add(pd)
        pd_objects.append((slug, ptype_str, options, pd))
        slug_to_propdef[slug] = pd

    # Batch-add all SelectOptions (in-memory, pre-generated UUIDs)
    for slug, ptype_str, options, pd in pd_objects:
        if ptype_str == "select" and options:
            opt_map = {}
            for j, label in enumerate(options[:10]):
                opt_id = uuid.uuid4()
                opt_value = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
                db.add(SelectOption(
                    id=opt_id,
                    property_id=pd.id,
                    value=opt_value,
                    label=label,
                    color=_SELECT_OPTION_COLORS[j % len(_SELECT_OPTION_COLORS)],
                    order=j,
                ))
                opt_map[label.lower().strip()] = opt_id
                opt_map[opt_value] = opt_id
            slug_to_option_map[slug] = opt_map

    await db.flush()
    return slug_to_propdef, slug_to_option_map



def _fuzzy_match_option(raw_val: str, opt_map: dict[str, object], *, strict: bool = False) -> object | None:
    """Try increasingly relaxed matching against a select option map.

    opt_map keys are already lowercased labels. Returns option ID or None.
    When strict=True, skip the first-option fallback to avoid incorrect matches.
    """
    normalized = str(raw_val).lower().strip()
    # 1. Exact match
    if normalized in opt_map:
        return opt_map[normalized]
    # 2. Slug-normalized match (e.g. "Under $1K" vs "under-1k")
    slug_val = _normalize_property_slug(normalized)
    for label, oid in opt_map.items():
        if _normalize_property_slug(label) == slug_val:
            return oid
    # 3. Substring/contains match (e.g. "1-3" matching "1-3 months")
    for label, oid in opt_map.items():
        if normalized in label or label in normalized:
            return oid
    # 4. First option fallback (better than dropping the value entirely)
    if not strict and opt_map:
        return next(iter(opt_map.values()))
    return None


def _create_select_options_from_labels(
    labels: list[str],
    property_def,
    db,
    opt_map: dict[str, object],
    opt_details: dict[str, dict],
) -> list[dict]:
    """Create SelectOption records from label strings, populating opt_map and opt_details.

    Returns the list of created option dicts (for the API response).
    Caller must await db.flush() after this.
    """
    created = []
    for j, label in enumerate(labels[:10]):
        opt_value = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
        opt = SelectOption(
            id=uuid.uuid4(),
            property_id=property_def.id,
            value=opt_value,
            label=label,
            color=_SELECT_OPTION_COLORS[j % len(_SELECT_OPTION_COLORS)],
            order=j,
        )
        db.add(opt)
        opt_map[label.lower().strip()] = opt.id
        opt_map[opt_value] = opt.id
        opt_details[str(opt.id)] = {
            "id": str(opt.id), "value": opt_value,
            "label": label, "color": opt.color,
        }
        created.append({
            "id": str(opt.id),
            "value": opt_value,
            "label": label,
            "color": opt.color,
            "order": j,
        })
    return created


def _resolve_property_def(raw_slug, slug_to_propdef):
    """Resolve a property definition by slug with fuzzy fallback."""
    slug = _normalize_property_slug(raw_slug)
    pd = slug_to_propdef.get(slug)
    if pd:
        return pd
    # Fallback: try matching by checking if slug is a substring of any known slug
    for known_slug, known_pd in slug_to_propdef.items():
        if slug in known_slug or known_slug in slug:
            return known_pd
    return None


def _write_custom_property_values(
    db,
    task_id,
    values,
    slug_to_propdef,
    slug_to_option_map,
    existing_pv_map=None,
) -> set[str]:
    """Add PropertyValue objects to session for a single task. No flush.

    Returns set of property slugs that were successfully written.
    """
    written_slugs: set[str] = set()
    for cpv in values:
        raw_slug = cpv.get("slug") if isinstance(cpv, dict) else cpv.slug
        pd = _resolve_property_def(raw_slug, slug_to_propdef)
        if not pd:
            logger.warning(f"[Engine] Unknown property slug '{raw_slug}' for task {task_id}, skipping")
            continue

        raw_val = cpv.get("value") if isinstance(cpv, dict) else cpv.value
        value_fields = {}

        if pd.property_type == PropertyType.SELECT:
            opt_map = (
                slug_to_option_map.get(pd.slug)
                or slug_to_option_map.get(_normalize_property_slug(pd.slug), {})
            )
            opt_id = _fuzzy_match_option(raw_val, opt_map) if opt_map else None
            if not opt_id:
                logger.warning(f"[Engine] No matching option for '{raw_val}' in property '{pd.slug}', skipping")
                continue
            value_fields["value_option_id"] = opt_id
        elif pd.property_type == PropertyType.TEXT:
            value_fields["value_text"] = str(raw_val)
        elif pd.property_type == PropertyType.NUMBER:
            try:
                # Handle strings like "$500" or "1,000"
                cleaned = re.sub(r"[^\d.\-]", "", str(raw_val))
                num = float(cleaned) if cleaned else 0.0
                # Clamp to NUMERIC(12,2) range
                value_fields["value_number"] = max(-9_999_999_999.99, min(9_999_999_999.99, num))
            except (ValueError, TypeError):
                value_fields["value_number"] = 0.0
        elif pd.property_type == PropertyType.DATE:
            try:
                value_fields["value_date"] = date.fromisoformat(str(raw_val))
            except ValueError:
                continue
        elif pd.property_type == PropertyType.CHECKBOX:
            try:
                value_fields["value_bool"] = _coerce_checkbox_value(raw_val)
            except ValueError:
                value_fields["value_bool"] = False
        elif pd.property_type == PropertyType.URL:
            value_fields["value_text"] = str(raw_val)
        else:
            continue

        existing_pv = None
        if existing_pv_map is not None:
            existing_pv = existing_pv_map.get((task_id, pd.id))

        if existing_pv:
            existing_pv.value_text = None
            existing_pv.value_number = None
            existing_pv.value_date = None
            existing_pv.value_bool = None
            existing_pv.value_option_id = None
            existing_pv.value_user_id = None
            for field, value in value_fields.items():
                setattr(existing_pv, field, value)
        else:
            new_pv = PropertyValue(
                task_id=task_id,
                property_id=pd.id,
                **value_fields,
            )
            db.add(new_pv)
            if existing_pv_map is not None:
                existing_pv_map[(task_id, pd.id)] = new_pv
        written_slugs.add(pd.slug)
    return written_slugs


def _get_default_property_value(pd, opt_map: dict) -> dict | None:
    """Return default PropertyValue fields for a property type, or None to skip."""
    ptype = _normalize_property_type(pd.property_type)
    if ptype == "select":
        if opt_map:
            first_opt_id = next(iter(opt_map.values()))
            return {"value_option_id": first_opt_id}
        return None
    elif ptype == "number":
        return {"value_number": 0.0}
    elif ptype == "checkbox":
        return {"value_bool": False}
    elif ptype in ("text", "url"):
        return {"value_text": ""}
    elif ptype == "date":
        return None  # No sensible default for dates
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
        output_shape: str | None = None,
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
            from app.ai.shapes import _SHAPE_DEPTH_FORCE, infer_generation_depth, validate_classification_depth
            default_tasks, default_groups = COMPLEXITY_TARGETS.get(complexity, (20, 4))
            final_task_target = task_target or default_tasks

            if output_shape:
                inferred_shape = output_shape
                if output_shape in _SHAPE_DEPTH_FORCE:
                    inferred_depth = _SHAPE_DEPTH_FORCE[output_shape]
                else:
                    inferred_depth = infer_generation_depth(intent, prompt)
            else:
                inferred_shape = infer_output_shape(intent, prompt, complexity)
                inferred_depth = infer_generation_depth(intent, prompt)

            inferred_shape, inferred_depth = validate_classification_depth(
                intent, inferred_shape, inferred_depth,
            )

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
                generation_depth=inferred_depth,
            )
            logger.info(f"[Engine] Using pre-selected: intent={intent}, complexity={complexity}, shape={inferred_shape}, depth={inferred_depth}, tasks={final_task_target}")
        else:
            classification = await self.router.run(
                prompt=prompt,
                team_size=team_size,
                target_date=target_date,
            )
            # User-selected shape overrides LLM inference
            if output_shape:
                from app.ai.shapes import _SHAPE_DEPTH_FORCE
                classification.output_shape = output_shape
                # Only force depth for truly incompatible shapes (document)
                if output_shape in _SHAPE_DEPTH_FORCE:
                    classification.generation_depth = _SHAPE_DEPTH_FORCE[output_shape]
                # Otherwise trust the LLM's classification

        # ── Step 2: Plan (single-pass: grouping + detailed tasks) ──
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
                "grouping_value": ec.grouping_value,
                "order": ec.order,
                "status": ec.status,
                "priority": ec.priority,
                "estimate_hours": ec.estimate_hours,
                "blocked_by_titles": ec.blocked_by_titles,
                "checklist": [item.model_dump() for item in ec.checklist],
                "acceptance_criteria": ec.acceptance_criteria,
                "role": ec.role,
                "artifact_hints": [h.model_dump() for h in ec.artifact_hints],
                "custom_property_values": [v.model_dump() for v in ec.custom_property_values],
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
            groups=[{"name": o.label, "slug": _normalize_property_slug(o.label)} for o in planner_result.grouping.options],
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
            grouping=planner_result.grouping,
            task_data_list=task_data_list,
            dependencies=dependencies,
            sched_result=sched_result,
            validation=validation,
            custom_properties=planner_result.custom_properties or None,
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
        # Load plot + tasks + primary grouping property
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        # Load primary grouping property + options
        grouping_options = []
        grouping_slug_to_option_id = {}
        if plot.primary_property_id:
            from sqlalchemy.orm import selectinload as _sil
            result = await db.execute(
                select(PropertyDefinition)
                .where(PropertyDefinition.id == plot.primary_property_id)
                .options(_sil(PropertyDefinition.options))
            )
            primary_prop = result.scalar_one_or_none()
            if primary_prop and primary_prop.options:
                grouping_options = sorted(primary_prop.options, key=lambda o: o.order)
                grouping_slug_to_option_id = {o.value: o.id for o in grouping_options}

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS)
            .where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build task list and grouping map for UnifiedSurgeon (single LLM call)
        grouping_map = ", ".join(f"{o.value} → {o.label}" for o in grouping_options) if grouping_options else "no grouping"
        grouping_slugs = [o.value for o in grouping_options]

        # Build lookup from task → grouping option value via PropertyValues
        task_grouping_values = {}
        if plot.primary_property_id:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            option_id_to_slug = {o.id: o.value for o in grouping_options}
            for pv in pv_result.scalars().all():
                task_grouping_values[pv.task_id] = option_id_to_slug.get(pv.value_option_id, "unknown")

        task_lines = []
        for c in tasks:
            slug = task_grouping_values.get(c.id, "unknown")
            desc = (c.description or "")[:80]
            task_lines.append(f"- [{slug}] {c.title}: {desc}")
        task_list = "\n".join(task_lines)
        max_order = max((c.order or 0 for c in tasks), default=0)

        # Load existing custom properties (single query with options eager-loaded)
        existing_custom_props = []
        custom_properties_block = "No custom properties defined yet."
        try:
            cp_result = await db.execute(
                select(PropertyDefinition)
                .where(PropertyDefinition.plot_id == plot_id, PropertyDefinition.is_system == False)
                .options(selectinload(PropertyDefinition.options))
            )
            existing_custom_props = cp_result.scalars().all()
            custom_properties_block = _build_custom_properties_block(existing_custom_props)
        except Exception:
            logger.warning("[Engine] Failed to load custom properties for surgeon", exc_info=True)

        plot_classification = (plot.settings or {}).get("classification", {})
        generation_depth, content_mode = derive_depth_from_settings(plot_classification)

        # Run unified surgeon (1 LLM call instead of 3)
        with track_usage() as tracker:
            surgeon_result = await self.unified_surgeon.run(
                plot_title=plot.name,
                total_tasks=len(tasks),
                grouping_options_map=grouping_map,
                grouping_slugs=grouping_slugs,
                task_list=task_list,
                instruction=instruction,
                max_order=max_order,
                custom_properties_block=custom_properties_block,
                content_mode=content_mode,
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
                task.trashed_at = utcnow()
                removed_count += 1

        # Modify tasks
        modified_count = 0
        first_option_id = grouping_slug_to_option_id[next(iter(grouping_slug_to_option_id))] if grouping_slug_to_option_id else None
        for mod in surgeon_result.modified_tasks:
            task = title_to_task.get(mod.original_title.lower().strip())
            if task:
                task.title = mod.title
                task.description = mod.description
                # Update grouping PropertyValue
                if plot.primary_property_id and mod.grouping_value:
                    opt_id = grouping_slug_to_option_id.get(mod.grouping_value, first_option_id)
                    if opt_id:
                        pv_result = await db.execute(
                            select(PropertyValue).where(
                                PropertyValue.task_id == task.id,
                                PropertyValue.property_id == plot.primary_property_id,
                            )
                        )
                        pv = pv_result.scalar_one_or_none()
                        if pv:
                            pv.value_option_id = opt_id
                        else:
                            db.add(PropertyValue(task_id=task.id, property_id=plot.primary_property_id, value_option_id=opt_id))
                suggestions = task.ai_suggestions or {}
                suggestions["checklist"] = [item.model_dump() for item in mod.checklist]
                suggestions["acceptance_criteria"] = mod.acceptance_criteria
                task.ai_suggestions = suggestions
                from sqlalchemy.orm.attributes import flag_modified
                flag_modified(task, "ai_suggestions")
                modified_tasks.append({"id": str(task.id), "title": task.title})
                modified_count += 1

        # Add new tasks
        added_count = 0
        if surgeon_result.new_tasks:
            new_seqs = await next_task_sequence(db, plot_id, len(surgeon_result.new_tasks))
        else:
            new_seqs = []
        for nc_idx, nc in enumerate(surgeon_result.new_tasks):
            max_order += 1
            mapped_priority = _PRIORITY_MAP.get(nc.priority) if nc.priority else None
            new_task = Task(
                title=nc.title,
                description=nc.description,
                status=_STATUS_MAP.get(nc.status, "todo"),
                order=max_order,
                sequence_number=new_seqs[nc_idx],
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
            added_tasks.append({"task": new_task, "title": nc.title, "priority": mapped_priority})
            added_count += 1

        # Update plot task count
        plot.total_tasks = (plot.total_tasks or 0) - removed_count + added_count

        # Flush to get IDs for new tasks
        await db.flush()

        # Set grouping PropertyValues for new tasks
        if plot.primary_property_id and grouping_slug_to_option_id:
            for item in added_tasks:
                nc_task_obj = item["task"]
                nc_title = item["title"]
                nc_data = next(
                    (nc for nc in surgeon_result.new_tasks
                     if nc.title.lower().strip() == nc_title.lower().strip()),
                    None,
                )
                if nc_data and nc_data.grouping_value:
                    opt_id = grouping_slug_to_option_id.get(nc_data.grouping_value, first_option_id)
                    if opt_id:
                        db.add(PropertyValue(task_id=nc_task_obj.id, property_id=plot.primary_property_id, value_option_id=opt_id))

        # Set priority PropertyValues for new tasks
        from app.services.system_properties import set_priority_property_value
        for item in added_tasks:
            if item.get("priority"):
                await set_priority_property_value(db, item["task"].id, plot_id, item["priority"])

        # Custom property handling (all wrapped in try/except for safety)
        try:
            from app.services.system_properties import SYSTEM_PROPERTY_DEFS

            # Create new custom properties (if any)
            new_prop_defs, new_option_maps = {}, {}
            if surgeon_result.new_custom_properties:
                max_prop_order = max(
                    (pd.order for pd in existing_custom_props),
                    default=len(SYSTEM_PROPERTY_DEFS),
                )
                async with db.begin_nested():
                    new_prop_defs, new_option_maps = await _create_custom_property_defs(
                        db,
                        plot_id,
                        surgeon_result.new_custom_properties,
                        start_order=max_prop_order + 1,
                        existing_slugs={pd.slug for pd in existing_custom_props},
                    )

            # Merge with existing for value lookups
            all_prop_defs = {
                _normalize_property_slug(pd.slug): pd
                for pd in existing_custom_props
            }
            all_prop_defs.update(new_prop_defs)
            all_option_maps = {}
            for pd in existing_custom_props:
                if pd.options:
                    all_option_maps[pd.slug] = {
                        key: o.id
                        for o in pd.options
                        for key in (o.label.lower().strip(), str(o.value).lower().strip())
                    }
            all_option_maps.update(new_option_maps)

            # Set values on new tasks
            if all_prop_defs:
                candidate_task_ids = [item["task"].id for item in added_tasks]
                for mod in surgeon_result.modified_tasks:
                    if mod.custom_property_values:
                        mod_task = title_to_task.get(mod.original_title.lower().strip())
                        if mod_task:
                            candidate_task_ids.append(mod_task.id)

                existing_pv_map = {}
                if candidate_task_ids:
                    pv_result = await db.execute(
                        select(PropertyValue).where(
                            PropertyValue.task_id.in_(candidate_task_ids),
                            PropertyValue.property_id.in_([pd.id for pd in all_prop_defs.values()]),
                        )
                    )
                    existing_pv_map = {
                        (pv.task_id, pv.property_id): pv
                        for pv in pv_result.scalars().all()
                    }

                for item in added_tasks:
                    nc_task_obj = item["task"]
                    nc_title = item["title"]
                    # Find matching NewTask data
                    nc_data = next(
                        (nc for nc in surgeon_result.new_tasks
                         if nc.title.lower().strip() == nc_title.lower().strip()),
                        None,
                    )
                    if nc_data and nc_data.custom_property_values:
                        _write_custom_property_values(
                            db, nc_task_obj.id,
                            [v.model_dump() for v in nc_data.custom_property_values],
                            all_prop_defs, all_option_maps, existing_pv_map=existing_pv_map,
                        )

                # Set values on modified tasks
                for mod in surgeon_result.modified_tasks:
                    if mod.custom_property_values:
                        mod_task = title_to_task.get(mod.original_title.lower().strip())
                        if mod_task:
                            _write_custom_property_values(
                                db, mod_task.id,
                                [v.model_dump() for v in mod.custom_property_values],
                                all_prop_defs, all_option_maps, existing_pv_map=existing_pv_map,
                            )
        except Exception:
            logger.warning("[Engine] Custom property handling failed in update_plot, continuing", exc_info=True)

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
        *,
        from_suggestion: bool = False,
        suggestion_title: str | None = None,
    ) -> Artifact:
        """Generate an artifact for a task and save to DB."""
        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.id == task_id)
        )
        task = result.scalar_one_or_none()
        if not task:
            raise ValueError(f"Task {task_id} not found")

        plot = await db.get(Plot, task.plot_id)

        # Neighbors for context (same plot, nearby order)
        neighbor_filter = [Task.plot_id == task.plot_id, Task.id != task_id, Task.trashed_at.is_(None)]
        neighbor_result = await db.execute(
            select(Task).where(*neighbor_filter).order_by(Task.order).limit(10)
        )
        neighbors = neighbor_result.scalars().all()
        neighbor_titles = [n.title for n in neighbors]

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
                role=suggestions.get("role", ""),
            )

        # Type label and color mapping (from block registry)
        config = block_registry.get_artifact_config(artifact_type)

        # Build lightweight preview for grid display (from block registry)
        preview = block_registry.build_preview(artifact_type, content)

        # Write to DB
        artifact = Artifact(
            title=artifact_title,
            description=f"AI-generated {artifact_type} for: {task.title}",
            artifact_type=_resolve_artifact_type_enum(artifact_type),
            artifact_type_key=artifact_type,
            content=content,
            preview_content=preview,
            type_label=config["label"],
            type_color=config["color"],
            icon=config["icon"],
            is_generated=True,
            is_suggested=False,
            from_suggestion=from_suggestion,
            suggestion_title=suggestion_title,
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
        role: str = "",
        shared_context: str = "",
        from_suggestion: bool = False,
        suggestion_title: str | None = None,
    ) -> Artifact:
        """Generate an artifact using pre-loaded context (no extra DB reads).

        This is the batch-optimized path: the caller pre-loads the plot, tasks,
        grouping, and neighbors once and passes the resolved strings here.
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
                role=role,
                shared_context=shared_context,
            )

        config = block_registry.get_artifact_config(artifact_type)
        preview = block_registry.build_preview(artifact_type, content)

        artifact = Artifact(
            title=artifact_title,
            description=f"AI-generated {artifact_type} for: {task_title}",
            artifact_type=_resolve_artifact_type_enum(artifact_type),
            artifact_type_key=artifact_type,
            content=content,
            preview_content=preview,
            type_label=config["label"],
            type_color=config["color"],
            icon=config["icon"],
            is_generated=True,
            is_suggested=False,
            from_suggestion=from_suggestion,
            suggestion_title=suggestion_title,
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
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.id == thread.task_id)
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
            result = await db.execute(
                select(Task)
                .where(*related_filter)
                .order_by(Task.order)
                .limit(8)
            )
            related = [f"{r.title} ({r.status})" for r in result.scalars().all()]

        suggestions = task.ai_suggestions or {} if task else {}

        task_phase_name = ""  # No longer tracked as a column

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
                task_priority=(_get_task_priority(task) if task else None) or "none",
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

    async def chat_stream(
        self,
        db: AsyncSession,
        thread_id,
        user_id,
        message: str,
    ):
        """Stream a task-level chat response. Yields SSE-formatted dicts.

        Same setup as ``chat()`` but streams text deltas progressively.
        """
        # Load thread + task + plot (identical to chat())
        thread = await db.get(Thread, thread_id)
        if not thread:
            raise ValueError(f"Thread {thread_id} not found")

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.id == thread.task_id)
        )
        task = result.scalar_one_or_none()
        plot = await db.get(Plot, task.plot_id) if task else None

        # Load conversation history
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
            result = await db.execute(
                select(Task).where(*related_filter).order_by(Task.order).limit(8)
            )
            related = [f"{r.title} ({r.status})" for r in result.scalars().all()]

        suggestions = task.ai_suggestions or {} if task else {}
        task_phase_name = ""

        artifact_titles = []
        if task:
            att_result = await db.execute(
                select(Artifact).where(Artifact.task_id == task.id).limit(10)
            )
            artifact_titles = [a.title for a in att_result.scalars().all()]

        # MCP tools
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # Stream from ChatAgent
        tracker = UsageTracker()
        from app.ai.client import _current_tracker
        token = _current_tracker.set(tracker)
        try:
            full_text = ""
            final_result = None

            async for item in self.chat_agent.run_stream(
                plot_title=plot.name if plot else "Unknown",
                plot_description=plot.description if plot else "",
                task_title=task.title if task else "Unknown",
                task_description=task.description if task else "",
                task_status=task.status if task else "todo",
                task_priority=(_get_task_priority(task) if task else None) or "none",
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
                integration_prompt_block="",
                mcp_tools=mcp_tool_defs,
                mcp_tool_executor=_mcp_executor if mcp_tools else None,
            ):
                if isinstance(item, str):
                    full_text += item
                    yield {"type": "text_delta", "delta": item}
                elif isinstance(item, dict):
                    final_result = item

            tracker.finalize()
        finally:
            _current_tracker.reset(token)

        if final_result is None:
            final_result = {"message": full_text, "actions": []}

        response_text = final_result["message"]
        actions = final_result.get("actions", [])

        # Fallback: if the LLM put the message in the tool call instead of
        # streaming text, emit it as a single delta so the UI gets content.
        if not full_text and response_text:
            yield {"type": "text_delta", "delta": response_text}

        # Execute actions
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

        if executed_actions:
            yield {"type": "actions", "actions": executed_actions}

        # Save assistant message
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

        yield {
            "type": "done",
            "message": {
                "id": str(assistant_msg.id),
                "role": "assistant",
                "content": assistant_msg.content,
                "created_at": assistant_msg.created_at.isoformat() if assistant_msg.created_at else None,
                "actions": extra_data.get("actions", []),
            },
        }

    async def _execute_chat_action(
        self,
        db: AsyncSession,
        task: Task,
        plot: Plot | None,
        action_data: dict,
        user_id,
    ) -> dict | None:
        """Execute a single chat action on a task via the block registry."""
        action = action_data.get("action", "")
        params = action_data.get("params", {})

        handler = block_registry.get_chat_action_handler(action)
        if handler is None:
            logger.warning("[Engine] Unknown chat action: %s", action)
            return None

        return await handler(
            db=db, task=task, plot=plot, params=params, user_id=user_id,
            engine=self,
        )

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
        group_scope: str | None = None,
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
        # Load plot, tasks, primary grouping property, conversation history
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        # Load primary grouping property + options for context
        grouping_options = []
        grouping_option_id_to_name = {}
        grouping_slug_to_option_id = {}
        grouping_slugs = []
        if plot.primary_property_id:
            from sqlalchemy.orm import selectinload as _sil
            gp_result = await db.execute(
                select(PropertyDefinition)
                .where(PropertyDefinition.id == plot.primary_property_id)
                .options(_sil(PropertyDefinition.options))
            )
            primary_prop = gp_result.scalar_one_or_none()
            if primary_prop and primary_prop.options:
                grouping_options = sorted(primary_prop.options, key=lambda o: o.order)
                grouping_option_id_to_name = {o.id: o.label for o in grouping_options}
                grouping_slug_to_option_id = {o.value: o.id for o in grouping_options}
                grouping_slugs = [o.value for o in grouping_options]

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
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

        # Build task→grouping name lookup via PropertyValues
        task_grouping_names = {}
        if plot.primary_property_id and grouping_option_id_to_name:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            for pv in pv_result.scalars().all():
                task_grouping_names[pv.task_id] = grouping_option_id_to_name.get(pv.value_option_id, "Unassigned")

        # Pre-compute shared context once (used by multiple skill handlers)
        from app.services.agent_memory import get_memory_context
        memory_context = await get_memory_context(db, user_id, plot_id)
        context_blocks = self._build_plot_context_blocks(
            grouping_options,
            tasks,
            task_grouping_names,
            focus_text=message,
        )

        # Fetch MCP tools for user (zero overhead if none configured)
        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # Step 1: Intent classification + Step 2: Route — all tracked
        with track_usage() as tracker:
            group_names = [o.label for o in grouping_options]
            intent_result = await self.intent_router.run(
                plot_title=plot.name,
                total_tasks=len(tasks),
                group_names=group_names,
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
                    group_names=group_names,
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
                    db, plot, tasks, task_grouping_names, intent_result.target_hint,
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
                    plot, tasks, task_grouping_names, message,
                    context_blocks, memory_context,
                )
            else:
                # MODIFY
                proposal = await self._handle_modify(
                    plot, grouping_options, tasks, task_grouping_names,
                    grouping_slugs, grouping_slug_to_option_id, message,
                    group_scope=group_scope,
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

    async def plot_chat_stream(
        self,
        db: AsyncSession,
        plot_id,
        thread_id,
        user_id,
        message: str,
        group_scope: str | None = None,
    ):
        """Stream plot-level chat. Yields SSE-formatted dicts.

        Only the READ path streams text progressively. All other intents
        (MODIFY, PROGRESS, RESEARCH, REVIEW, COMMUNICATE) return atomically
        since they produce structured output.
        """
        # ---- identical setup as plot_chat() ----
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        grouping_options = []
        grouping_option_id_to_name = {}
        grouping_slug_to_option_id = {}
        grouping_slugs = []
        if plot.primary_property_id:
            from sqlalchemy.orm import selectinload as _sil
            gp_result = await db.execute(
                select(PropertyDefinition)
                .where(PropertyDefinition.id == plot.primary_property_id)
                .options(_sil(PropertyDefinition.options))
            )
            primary_prop = gp_result.scalar_one_or_none()
            if primary_prop and primary_prop.options:
                grouping_options = sorted(primary_prop.options, key=lambda o: o.order)
                grouping_option_id_to_name = {o.id: o.label for o in grouping_options}
                grouping_slug_to_option_id = {o.value: o.id for o in grouping_options}
                grouping_slugs = [o.value for o in grouping_options]

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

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
        if (
            history
            and history[-1]["role"] == "user"
            and str(history[-1]["content"]).strip() == message.strip()
        ):
            history = history[:-1]

        task_grouping_names = {}
        if plot.primary_property_id and grouping_option_id_to_name:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            for pv in pv_result.scalars().all():
                task_grouping_names[pv.task_id] = grouping_option_id_to_name.get(pv.value_option_id, "Unassigned")

        from app.services.agent_memory import get_memory_context
        memory_context = await get_memory_context(db, user_id, plot_id)
        context_blocks = self._build_plot_context_blocks(
            grouping_options, tasks, task_grouping_names, focus_text=message,
        )

        mcp_tools = await mcp_manager.get_tools_for_user(db, user_id)
        mcp_tool_defs = mcp_tools_to_anthropic(mcp_tools) if mcp_tools else []

        async def _mcp_executor(name, args):
            return await mcp_manager.call_tool(user_id, name, args)

        # ---- intent classification (synchronous — fast model) ----
        with track_usage() as tracker:
            group_names = [o.label for o in grouping_options]
            intent_result = await self.intent_router.run(
                plot_title=plot.name,
                total_tasks=len(tasks),
                group_names=group_names,
                user_message=message,
            )

            if (
                intent_result.intent == "AMBIGUOUS" or intent_result.confidence < 0.7
            ) and intent_result.confidence >= 0.45:
                precise_intent = await self.intent_router_precise.run(
                    plot_title=plot.name,
                    total_tasks=len(tasks),
                    group_names=group_names,
                    user_message=message,
                )
                if precise_intent.intent != "AMBIGUOUS" and precise_intent.confidence >= 0.7:
                    intent_result = precise_intent

            yield {"type": "intent", "intent": intent_result.intent, "confidence": intent_result.confidence}

            # ---- Route based on intent ----
            if intent_result.intent == "AMBIGUOUS" or intent_result.confidence < 0.7:
                usage_model = tracker.records[-1].model if tracker.records else self.intent_router.llm.model
                await record_llm_usage(
                    db, tracker=tracker,
                    model=usage_model,
                    provider=self.intent_router.llm.provider,
                    request_type="plot_chat",
                    user_id=user_id, plot_id=plot_id, thread_id=thread_id,
                )
                result_dict = self._handle_clarification(intent_result, message)
                yield {"type": "response", **result_dict}
                yield {"type": "done", "result": result_dict}
                return

            if intent_result.intent == "READ":
                # Stream READ responses progressively
                statistics_block, groups_block, tasks_block = context_blocks
                full_text = ""
                async for chunk in self.read_agent.run_stream(
                    plot_title=plot.name,
                    plot_description=plot.description or "",
                    statistics_block=statistics_block,
                    groups_block=groups_block,
                    tasks_block=tasks_block,
                    conversation_history=history,
                    user_message=message,
                    mcp_tools=mcp_tool_defs,
                    mcp_tool_executor=_mcp_executor if mcp_tools else None,
                ):
                    full_text += chunk
                    yield {"type": "text_delta", "delta": chunk}

                result_dict = {
                    "response_type": "read",
                    "content": full_text,
                    "proposal": None,
                    "clarification": None,
                }
            elif intent_result.intent == "PROGRESS":
                result_dict = await self._handle_progress_chat(
                    plot, context_blocks, memory_context,
                )
                yield {"type": "response", **result_dict}
                # skip to done
                result_dict = result_dict  # keep for message saving below
            elif intent_result.intent == "RESEARCH":
                result_dict = await self._handle_research_chat(
                    db, plot, tasks, task_grouping_names, intent_result.target_hint,
                    memory_context,
                    mcp_tools=mcp_tool_defs,
                    mcp_tool_executor=_mcp_executor if mcp_tools else None,
                )
                yield {"type": "response", **result_dict}
            elif intent_result.intent == "REVIEW":
                result_dict = await self._handle_review_chat(
                    db, plot, tasks, intent_result.target_hint, memory_context,
                )
                yield {"type": "response", **result_dict}
            elif intent_result.intent == "COMMUNICATE":
                result_dict = await self._handle_communicate_chat(
                    plot, tasks, task_grouping_names, message,
                    context_blocks, memory_context,
                )
                yield {"type": "response", **result_dict}
            else:
                # MODIFY — returns proposal atomically
                proposal = await self._handle_modify(
                    plot, grouping_options, tasks, task_grouping_names,
                    grouping_slugs, grouping_slug_to_option_id, message,
                    group_scope=group_scope,
                )
                result_dict = {
                    "response_type": "proposal",
                    "content": proposal["summary"],
                    "proposal": proposal,
                    "clarification": None,
                }
                yield {"type": "response", **result_dict}

        usage_model = tracker.records[-1].model if tracker.records else self.intent_router.llm.model
        await record_llm_usage(
            db, tracker=tracker,
            model=usage_model,
            provider=self.intent_router.llm.provider,
            request_type="plot_chat",
            user_id=user_id, plot_id=plot_id, thread_id=thread_id,
        )

        yield {"type": "done", "result": result_dict}

    async def _handle_read(
        self, plot, context_blocks, history, message,
        mcp_tools: list[dict] | None = None,
        mcp_tool_executor=None,
    ) -> str:
        """Call PlotReadAgent with pre-computed context blocks."""
        statistics_block, groups_block, tasks_block = context_blocks

        return await self.read_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            statistics_block=statistics_block,
            groups_block=groups_block,
            tasks_block=tasks_block,
            conversation_history=history,
            user_message=message,
            mcp_tools=mcp_tools,
            mcp_tool_executor=mcp_tool_executor,
        )

    async def _handle_modify(
        self, plot, grouping_options, tasks, task_grouping_names,
        grouping_slugs, grouping_slug_to_option_id, instruction,
        group_scope: str | None = None,
    ) -> dict:
        """Call UnifiedSurgeonAgent and return proposal dict."""
        from difflib import SequenceMatcher

        # Build grouping map string
        grouping_map = ", ".join(f"{o.value} → {o.label}" for o in grouping_options) if grouping_options else "no grouping"

        # Group-scoped refinement: filter tasks and prepend scope instructions
        scoped_instruction = instruction
        if group_scope:
            # Find group label from slug
            group_label = group_scope
            for o in grouping_options:
                if o.value == group_scope:
                    group_label = o.label
                    break

            scoped_instruction = (
                f"[SCOPE: Only modify tasks in the '{group_label}' group. "
                f"All new tasks MUST use grouping_value='{group_scope}'.]\n\n"
                f"{instruction}"
            )

        # Build task list — when group-scoped, show scoped tasks fully and others as read-only context
        task_lines = []
        other_task_lines = []
        for t in tasks:
            slug = task_grouping_names.get(t.id, "unknown")
            desc = (t.description or "")[:80]
            line = f"- [{slug}] {t.title}: {desc}"
            if group_scope and slug != group_scope:
                other_task_lines.append(line)
            else:
                task_lines.append(line)

        task_list = "\n".join(task_lines)
        if group_scope and other_task_lines:
            task_list += "\n\n[READ-ONLY — other groups, do NOT modify these:]\n" + "\n".join(other_task_lines)

        scoped_tasks = [t for t in tasks if not group_scope or task_grouping_names.get(t.id, "unknown") == group_scope]
        max_order = max((t.order or 0 for t in tasks), default=0)

        plot_classification = (plot.settings or {}).get("classification", {})
        generation_depth, content_mode = derive_depth_from_settings(plot_classification)

        result = await self.unified_surgeon.run(
            plot_title=plot.name,
            total_tasks=len(scoped_tasks) if group_scope else len(tasks),
            grouping_options_map=grouping_map,
            grouping_slugs=grouping_slugs,
            task_list=task_list,
            instruction=scoped_instruction,
            max_order=max_order,
            content_mode=content_mode,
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
        task_grouping_names: dict,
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
            if task.due_date and task.due_date < today and task.status != "done":
                score += 7
            tp = (_get_task_priority(task) or "").lower()
            if tp == "urgent":
                score += 4
            elif tp == "high":
                score += 2

            if focus_tokens:
                hay = (
                    f"{task.title} {task.description or ''} "
                    f"{task_grouping_names.get(task.id, '')}"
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

    def _build_plot_context_blocks(self, grouping_options, tasks, task_grouping_names, focus_text: str = ""):
        """Build reusable statistics/groups/tasks blocks for skill handlers."""
        from collections import Counter

        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(p for t in tasks for p in [_get_task_priority(t)] if p)
        group_task_counts = Counter(
            task_grouping_names.get(t.id, "Unassigned") for t in tasks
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
        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())
        priority_parts = ", ".join(f"{count} {p}" for p, count in priority_counts.items())
        group_parts = ", ".join(f"{name} ({count})" for name, count in group_task_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By group: {group_parts}
- By priority: {priority_parts}
- Estimated hours: {round(total_hours)}h total
- Overdue: {len(overdue)} task{'s' if len(overdue) != 1 else ''}{' (' + ', '.join(t.title for t in overdue[:5]) + ')' if overdue else ''}"""

        groups_lines = []
        for o in grouping_options:
            count = group_task_counts.get(o.label, 0)
            groups_lines.append(f"- {o.label} ({count} tasks): {o.description or 'No description'}")
        groups_block = "GROUPS:\n" + "\n".join(groups_lines) if groups_lines else "GROUPS:\nNo grouping defined."

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            task_grouping_names,
            focus_text=focus_text,
        )
        tasks_lines = []
        for t in tasks_for_context:
            group_name = task_grouping_names.get(t.id, "Unassigned")
            due = f", due {t.due_date}" if t.due_date else ""
            tasks_lines.append(f"- [{group_name}] {t.title} ({t.status}, {_get_task_priority(t) or 'none'}{due})")
        if omitted_count:
            tasks_lines.append(f"- ... {omitted_count} additional tasks omitted for brevity")
        tasks_block = "TASKS:\n" + "\n".join(tasks_lines)

        return statistics_block, groups_block, tasks_block

    async def _handle_progress_chat(
        self, plot, context_blocks, memory_context,
    ) -> dict:
        """Handle PROGRESS intent via ProgressAgent, return skill_result."""
        statistics_block, groups_block, tasks_block = context_blocks

        report = await self.progress_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            start_date=str(plot.start_date) if plot.start_date else "",
            target_date=str(plot.end_date) if plot.end_date else "",
            today=str(date.today()),
            groups_block=groups_block,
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
        self, db, plot, tasks, task_grouping_names, target_hint,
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

        # Use already-loaded grouping names instead of extra DB query
        phase_name = task_grouping_names.get(task.id, "Unassigned")

        related_titles = [t.title for t in tasks if t.id != task.id]

        plot_classification = (plot.settings or {}).get("classification", {})
        generation_depth, content_mode = derive_depth_from_settings(plot_classification)

        research = await self.research_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            task_title=task.title,
            task_description=task.description or "",
            task_phase=phase_name,
            task_priority=_get_task_priority(task) or "none",
            related_tasks=related_titles,
            memory_context=memory_context,
            mcp_tools=mcp_tools,
            mcp_tool_executor=mcp_tool_executor,
            content_mode=content_mode,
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
        self, plot, tasks, task_grouping_names, message,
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

        statistics_block, groups_block, tasks_block = context_blocks

        # Recent activity
        recently_done = [t for t in tasks if t.status == "done"]
        recently_done.sort(key=lambda t: t.updated_at or t.created_at, reverse=True)
        activity_lines = [f"- Completed: {t.title}" for t in recently_done[:10]]
        recent_activity_block = "RECENT ACTIVITY:\n" + "\n".join(activity_lines) if activity_lines else ""

        comm = await self.communication_agent.run(
            plot_title=plot.name,
            plot_description=plot.description or "",
            statistics_block=statistics_block,
            groups_block=groups_block,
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
        # Load plot + primary grouping property + tasks
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        # Load primary grouping property options
        slug_to_option_id: dict[str, object] = {}
        primary_prop_id = plot.primary_property_id
        if primary_prop_id:
            result = await db.execute(
                select(SelectOption).where(SelectOption.property_id == primary_prop_id).order_by(SelectOption.order)
            )
            for opt in result.scalars().all():
                slug_to_option_id[opt.value] = opt.id
        first_option_id = next(iter(slug_to_option_id.values()), None) if slug_to_option_id else None

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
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
                task.trashed_at = utcnow()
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
        # Count accepted new tasks first for sequence allocation
        accepted_new_count = sum(1 for i in range(len(new_tasks_data)) if (offset + i) in accepted_set)
        proposal_seqs = await next_task_sequence(db, plot_id, accepted_new_count) if accepted_new_count else []
        seq_idx = 0
        for i, nc in enumerate(new_tasks_data):
            if (offset + i) not in accepted_set:
                continue
            max_order += 1
            nc_priority = _PRIORITY_MAP.get(nc.get("priority", ""), None) if nc.get("priority") else None
            new_task = Task(
                title=nc["title"],
                description=nc["description"],
                status=_STATUS_MAP.get(nc.get("status", "todo"), "todo"),
                order=max_order,
                sequence_number=proposal_seqs[seq_idx],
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
            added_tasks.append({"task": new_task, "title": nc["title"], "grouping_value": nc.get("grouping_value"), "priority": nc_priority})
            added_count += 1
            seq_idx += 1

        # Update plot task count
        plot.total_tasks = (plot.total_tasks or 0) - removed_count + added_count

        await db.flush()

        # Create PropertyValues for grouping on modified and new tasks
        if primary_prop_id and slug_to_option_id:
            # Update grouping for modified tasks (respect accepted_set)
            offset_mod = len(removed_titles)
            for i, mod in enumerate(modified_tasks_data):
                if (offset_mod + i) not in accepted_set:
                    continue
                gv = mod.get("grouping_value")
                if gv:
                    task = title_to_task.get(mod["original_title"].lower().strip())
                    if task:
                        opt_id = slug_to_option_id.get(gv, first_option_id)
                        if opt_id:
                            # Check for existing PV
                            existing = await db.execute(
                                select(PropertyValue).where(
                                    PropertyValue.task_id == task.id,
                                    PropertyValue.property_id == primary_prop_id,
                                )
                            )
                            pv = existing.scalar_one_or_none()
                            if pv:
                                pv.value_option_id = opt_id
                            else:
                                db.add(PropertyValue(task_id=task.id, property_id=primary_prop_id, value_option_id=opt_id))

            # Create grouping for new tasks
            for item in added_tasks:
                gv = item.get("grouping_value")
                if gv:
                    opt_id = slug_to_option_id.get(gv, first_option_id)
                    if opt_id:
                        db.add(PropertyValue(task_id=item["task"].id, property_id=primary_prop_id, value_option_id=opt_id))

        # Set priority PropertyValues for new tasks
        from app.services.system_properties import set_priority_property_value
        for item in added_tasks:
            if item.get("priority"):
                await set_priority_property_value(db, item["task"].id, plot_id, item["priority"])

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

        Combines plot metadata, grouping property, and task data into a strategic overview.
        Stores the result on plot.executive_summary and returns it.
        """
        plot = await db.get(Plot, plot_id)
        if not plot:
            raise ValueError(f"Plot {plot_id} not found")

        # If already generated and recent, return cached
        if plot.executive_summary:
            return plot.executive_summary

        # Load primary grouping property options
        grouping_options = []
        if plot.primary_property_id:
            result = await db.execute(
                select(SelectOption).where(
                    SelectOption.property_id == plot.primary_property_id
                ).order_by(SelectOption.order)
            )
            grouping_options = list(result.scalars().all())

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS)
            .where(Task.plot_id == plot_id, Task.trashed_at.is_(None))
            .order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build task grouping lookup
        task_grouping_names: dict = {}
        if plot.primary_property_id:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            option_id_to_label = {opt.id: opt.label for opt in grouping_options}
            for pv in pv_result.scalars().all():
                task_grouping_names[pv.task_id] = option_id_to_label.get(pv.value_option_id, "Unassigned")

        # Build context
        group_lines = []
        for opt in grouping_options:
            task_count = sum(1 for t in tasks if task_grouping_names.get(t.id) == opt.label)
            done_count = sum(1 for t in tasks if task_grouping_names.get(t.id) == opt.label and t.status == "done")
            group_lines.append(f"- {opt.label}: {task_count} tasks ({done_count} done). {opt.description or ''}")

        total_done = sum(1 for t in tasks if t.status == "done")
        completion_pct = round(total_done / len(tasks) * 100) if tasks else 0

        context = f"""Plan: {plot.name}
Goal: {plot.goal or plot.description or 'N/A'}
Intent: {plot.intent or 'general'}
Duration: {plot.duration_days or 'ongoing'} days
Tasks: {len(tasks)} total, {total_done} completed ({completion_pct}%)
Groups:
{chr(10).join(group_lines)}"""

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
2. Describe the key groups/categories and methodology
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
        grouping,
        task_data_list: list[dict],
        dependencies: list[tuple[str, str]],
        sched_result: dict,
        validation,
        existing_plot_id=None,
        grouping_option_id_map: dict[str, object] | None = None,
        custom_properties=None,
    ) -> Plot:
        """Write the complete generated plot to the database.

        If existing_plot_id is provided (SSE streaming path), updates the stub plot
        instead of creating a new row.

        If grouping_option_id_map is provided, uses pre-generated UUIDs for
        grouping option PKs (used by SSE streaming to send option IDs before DB write).

        grouping is a GroupingPropertyDef with property_name, property_slug, options.
        task_data_list contains the generated task data dicts to persist.
        """
        settings_json = {
            "classification": {
                "intent": classification.intent,
                "complexity": classification.complexity,
                "certainty": classification.certainty,
                "is_work": classification.is_work,
                "output_shape": classification.output_shape,
                "generation_depth": classification.generation_depth,
                "content_mode": classification.content_mode,  # backward compat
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
            key = await generate_plot_key(db, classification.title)
            plot = Plot(
                name=classification.title,
                slug=str(uuid.uuid4()),
                key=key,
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

        # Create primary grouping PropertyDefinition + SelectOptions
        from app.ai.schemas import GroupingPropertyDef
        grouping_def = grouping if isinstance(grouping, GroupingPropertyDef) else GroupingPropertyDef(**grouping) if isinstance(grouping, dict) else grouping

        primary_prop = PropertyDefinition(
            plot_id=plot.id,
            name=grouping_def.property_name,
            slug=grouping_def.property_slug,
            property_type=PropertyType.SELECT,
            is_system=False,
            order=0,
        )
        db.add(primary_prop)
        await db.flush()  # Get primary_prop.id

        plot.primary_property_id = primary_prop.id

        # Create SelectOptions for the grouping property
        slug_to_option_id: dict[str, object] = {}
        for i, opt_def in enumerate(grouping_def.options):
            opt_slug = opt_def.label.lower().replace(" ", "-").replace("&", "and")
            pre_id = grouping_option_id_map.get(opt_slug) if grouping_option_id_map else None
            opt = SelectOption(
                property_id=primary_prop.id,
                value=opt_slug,
                label=opt_def.label,
                color=opt_def.color,
                description=opt_def.description,
                order=i,
            )
            if pre_id:
                opt.id = pre_id
            db.add(opt)
            slug_to_option_id[opt_slug] = pre_id or opt

        if not grouping_option_id_map:
            await db.flush()  # Get option IDs
            slug_to_option_id = {
                slug: (opt.id if hasattr(opt, 'id') else opt)
                for slug, opt in slug_to_option_id.items()
            }

        # Create all system properties (status, priority, etc.)
        from app.services.system_properties import ensure_system_properties, SYSTEM_PROPERTY_DEFS
        sys_props, option_maps = await ensure_system_properties(db, plot.id)

        # Create custom properties (1 flush for all definitions + options)
        custom_prop_defs, custom_option_maps = {}, {}
        if custom_properties:
            try:
                async with db.begin_nested():
                    custom_prop_defs, custom_option_maps = await _create_custom_property_defs(
                        db,
                        plot.id,
                        custom_properties,
                        start_order=len(SYSTEM_PROPERTY_DEFS) + 1,  # +1 for primary grouping prop
                        existing_slugs={primary_prop.slug} | {pd.slug for pd in sys_props.values()},
                    )
            except Exception as e:
                logger.error(
                    f"[Engine] Failed to create custom properties: {type(e).__name__}: {e}. "
                    f"Retrying without nested transaction...",
                    exc_info=True,
                )
                # Retry without savepoint — let it fail hard if still broken
                try:
                    custom_prop_defs, custom_option_maps = await _create_custom_property_defs(
                        db,
                        plot.id,
                        custom_properties,
                        start_order=len(SYSTEM_PROPERTY_DEFS) + 1,
                        existing_slugs={primary_prop.slug} | {pd.slug for pd in sys_props.values()},
                    )
                except Exception:
                    logger.error("[Engine] Custom property creation retry also failed", exc_info=True)

        # Create Tasks (batch — single flush for all tasks)
        first_option_id = next(iter(slug_to_option_id.values()), None) if slug_to_option_id else None
        # Resolve first_option_id if it's still a SelectOption object
        if first_option_id and hasattr(first_option_id, 'id'):
            first_option_id = first_option_id.id

        temp_to_task: list[tuple[str, Task, str | None, str | None]] = []  # (temp_id, task, grouping_value, priority)
        batch_seqs = await next_task_sequence(db, plot.id, len(task_data_list)) if task_data_list else []
        for td_idx, td in enumerate(task_data_list):
            mapped_priority = _PRIORITY_MAP.get(td.get("priority", ""), None) if td.get("priority") else None
            task = Task(
                title=td["title"],
                description=td["description"],
                status=_STATUS_MAP.get(td.get("status", "todo"), "todo"),
                order=td.get("order", 0),
                sequence_number=batch_seqs[td_idx],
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
            temp_to_task.append((td["id"], task, td.get("grouping_value"), mapped_priority))

        await db.flush()  # Single round-trip for all tasks
        id_map: dict[str, object] = {tid: t.id for tid, t, _, _ in temp_to_task}

        # Create PropertyValues for grouping, status, and priority per task
        status_prop = sys_props.get("status")
        priority_prop = sys_props.get("priority")
        status_option_map = option_maps.get("status", {})
        priority_option_map = option_maps.get("priority", {})

        for td_id, task_obj, grouping_value, task_priority in temp_to_task:
            # Grouping property value
            if grouping_value:
                opt_id = slug_to_option_id.get(grouping_value)
                if opt_id and hasattr(opt_id, 'id'):
                    opt_id = opt_id.id
                if opt_id is None and first_option_id is not None:
                    logger.warning(f"Task '{task_obj.title}' had unknown grouping value '{grouping_value}', assigned to first option")
                    opt_id = first_option_id
                if opt_id:
                    db.add(PropertyValue(
                        task_id=task_obj.id,
                        property_id=primary_prop.id,
                        value_option_id=opt_id,
                    ))

            if status_prop and task_obj.status:
                opt_id = status_option_map.get(task_obj.status)
                if opt_id:
                    db.add(PropertyValue(task_id=task_obj.id, property_id=status_prop.id, value_option_id=opt_id))

            if priority_prop and task_priority:
                opt_id = priority_option_map.get(task_priority)
                if opt_id:
                    db.add(PropertyValue(task_id=task_obj.id, property_id=priority_prop.id, value_option_id=opt_id))

            # Custom property values — write LLM-generated values, then fill defaults
            if custom_prop_defs:
                td_match = next((td for td in task_data_list if td["id"] == td_id), None)
                cpv_data = td_match.get("custom_property_values", []) if td_match else []

                # Write LLM-generated values; returns set of actually-written property slugs
                written_slugs: set[str] = set()
                if cpv_data:
                    try:
                        written_slugs = _write_custom_property_values(
                            db, task_obj.id, cpv_data, custom_prop_defs, custom_option_maps
                        )
                    except Exception:
                        logger.warning(f"[Engine] Failed to write custom props for task '{task_obj.title}'", exc_info=True)

                # Fill in default values for any custom property not yet set
                missing_props = set(custom_prop_defs.keys()) - written_slugs
                if missing_props:
                    logger.info(f"[Engine] Task '{task_obj.title}': LLM provided {len(written_slugs)}/{len(custom_prop_defs)} props, filling defaults for: {missing_props}")
                for slug, pd in custom_prop_defs.items():
                    if slug in written_slugs:
                        continue
                    default_fields = _get_default_property_value(
                        pd, custom_option_maps.get(slug, {})
                    )
                    if default_fields:
                        db.add(PropertyValue(
                            task_id=task_obj.id,
                            property_id=pd.id,
                            **default_fields,
                        ))
                        written_slugs.add(slug)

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
        plot.views = generate_views(classification, str(primary_prop.id))

        logger.info(
            f"[Engine] Pre-commit: plot={plot.id}, grouping_options={len(grouping_def.options)}, "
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
                f"{len(task_data_list)} tasks, {len(grouping_def.options)} grouping options."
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
                for _, task_obj, _, _ in temp_to_task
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

        # Load primary grouping property options
        grouping_options = []
        if plot.primary_property_id:
            result = await db.execute(
                select(SelectOption).where(
                    SelectOption.property_id == plot.primary_property_id
                ).order_by(SelectOption.order)
            )
            grouping_options = list(result.scalars().all())

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build task grouping lookup
        task_grouping_names: dict = {}
        if plot.primary_property_id and tasks:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            option_id_to_label = {opt.id: opt.label for opt in grouping_options}
            for pv in pv_result.scalars().all():
                task_grouping_names[pv.task_id] = option_id_to_label.get(pv.value_option_id, "Unassigned")

        # Build context blocks
        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(p for t in tasks for p in [_get_task_priority(t)] if p)
        group_task_counts = Counter(
            task_grouping_names.get(t.id, "Unassigned") for t in tasks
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
        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())
        priority_parts = ", ".join(f"{count} {p}" for p, count in priority_counts.items())
        group_parts = ", ".join(f"{name} ({count})" for name, count in group_task_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By group: {group_parts}
- By priority: {priority_parts}
- Estimated hours: {round(total_hours)}h total
- Overdue: {len(overdue)} task{'s' if len(overdue) != 1 else ''}{' (' + ', '.join(t.title for t in overdue[:5]) + ')' if overdue else ''}"""

        groups_lines = []
        for opt in grouping_options:
            count = group_task_counts.get(opt.label, 0)
            groups_lines.append(f"- {opt.label} ({count} tasks): {opt.description or 'No description'}")
        groups_block = "GROUPS:\n" + "\n".join(groups_lines)

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            task_grouping_names,
        )
        tasks_lines = []
        for t in tasks_for_context:
            group_name = task_grouping_names.get(t.id, "Unassigned")
            due = f", due {t.due_date}" if t.due_date else ""
            tasks_lines.append(f"- [{group_name}] {t.title} ({t.status}, {_get_task_priority(t) or 'none'}{due})")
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
                groups_block=groups_block,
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

        # Get grouping name
        group_name = "Unassigned"
        if plot.primary_property_id:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.task_id == task.id,
                    PropertyValue.property_id == plot.primary_property_id,
                )
            )
            pv = pv_result.scalar_one_or_none()
            if pv and pv.value_option_id:
                opt_result = await db.execute(
                    select(SelectOption).where(SelectOption.id == pv.value_option_id)
                )
                opt = opt_result.scalar_one_or_none()
                if opt:
                    group_name = opt.label

        # Get related tasks
        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(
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

        plot_classification = (plot.settings or {}).get("classification", {})
        generation_depth, content_mode = derive_depth_from_settings(plot_classification)

        with track_usage() as tracker:
            research = await self.research_agent.run(
                plot_title=plot.name,
                plot_description=plot.description or "",
                task_title=task.title,
                task_description=task.description or "",
                task_phase=group_name,
                task_priority=_get_task_priority(task) or "none",
                related_tasks=related_titles,
                memory_context=memory_context,
                mcp_tools=mcp_tool_defs if mcp_tools else None,
                mcp_tool_executor=_mcp_executor if mcp_tools else None,
                content_mode=content_mode,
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

        # Load primary grouping property options
        grouping_options = []
        if plot.primary_property_id:
            result = await db.execute(
                select(SelectOption).where(
                    SelectOption.property_id == plot.primary_property_id
                ).order_by(SelectOption.order)
            )
            grouping_options = list(result.scalars().all())

        result = await db.execute(
            select(Task).options(*_TASK_PV_OPTIONS).where(Task.plot_id == plot_id, Task.trashed_at.is_(None)).order_by(Task.order)
        )
        tasks = result.scalars().all()

        # Build task grouping lookup
        task_grouping_names: dict = {}
        if plot.primary_property_id and tasks:
            pv_result = await db.execute(
                select(PropertyValue).where(
                    PropertyValue.property_id == plot.primary_property_id,
                    PropertyValue.task_id.in_([t.id for t in tasks]),
                )
            )
            option_id_to_label = {opt.id: opt.label for opt in grouping_options}
            for pv in pv_result.scalars().all():
                task_grouping_names[pv.task_id] = option_id_to_label.get(pv.value_option_id, "Unassigned")

        # Statistics block
        status_counts = Counter(t.status for t in tasks)
        priority_counts = Counter(p for t in tasks for p in [_get_task_priority(t)] if p)
        group_task_counts = Counter(
            task_grouping_names.get(t.id, "Unassigned") for t in tasks
        )
        done_count = status_counts.get("done", 0)
        completion_pct = round(done_count / len(tasks) * 100) if tasks else 0

        status_parts = ", ".join(f"{count} {s}" for s, count in status_counts.items())

        statistics_block = f"""STATISTICS:
- Total: {len(tasks)} tasks ({status_parts})
- Completion: {completion_pct}%
- By priority: {', '.join(f'{count} {p}' for p, count in priority_counts.items())}"""

        groups_lines = [f"- {opt.label}: {opt.description or 'No description'}" for opt in grouping_options]
        groups_block = "GROUPS:\n" + "\n".join(groups_lines)

        tasks_for_context, omitted_count = self._select_context_tasks(
            tasks,
            task_grouping_names,
            focus_text=instructions,
        )
        tasks_lines = []
        for t in tasks_for_context:
            group_name = task_grouping_names.get(t.id, "Unassigned")
            tasks_lines.append(f"- [{group_name}] {t.title} ({t.status})")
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
                groups_block=groups_block,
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

    # =========================================================================
    # AI PROPERTY FILL
    # =========================================================================

    async def ai_fill_property_values(
        self,
        db: AsyncSession,
        plot: Plot,
        property_def: PropertyDefinition,
        tasks: list[Task],
        user_id,
        task_ids: list | None = None,
    ) -> dict:
        """Fill property values for tasks using AI. Returns response dict."""
        from app.ai.client import fast_llm
        from app.ai.schemas import AIFillResult
        from app.ai.prompts import AI_PROPERTY_FILL_SYSTEM

        ptype = _normalize_property_type(property_def.property_type)

        # Filter to specific task_ids if provided
        if task_ids:
            task_id_set = set(str(tid) for tid in task_ids)
            tasks = [t for t in tasks if str(t.id) in task_id_set]

        # Skip tasks that already have a value for this property
        tasks_to_fill = []
        for t in tasks:
            has_value = False
            for pv in (t.property_values or []):
                if str(pv.property_id) == str(property_def.id):
                    has_value = True
                    break
            if not has_value and ptype == "multi_select":
                for msv in (t.multi_select_values or []):
                    if str(msv.property_id) == str(property_def.id):
                        has_value = True
                        break
            if not has_value:
                tasks_to_fill.append(t)

        if not tasks_to_fill:
            return {
                "created_options": None,
                "values": {},
                "total_filled": 0,
                "total_skipped": len(tasks),
            }

        # Load all property definitions for context
        prop_defs_result = await db.execute(
            select(PropertyDefinition)
            .options(selectinload(PropertyDefinition.options))
            .where(
                PropertyDefinition.plot_id == plot.id,
                PropertyDefinition.is_system == False,
            )
            .order_by(PropertyDefinition.order)
        )
        all_prop_defs = prop_defs_result.scalars().all()

        # Build existing properties context (excluding current property)
        existing_props_lines = []
        for pd in all_prop_defs:
            if str(pd.id) == str(property_def.id):
                continue
            line = f"- {pd.name} ({_normalize_property_type(pd.property_type)})"
            if pd.options:
                labels = [o.label for o in pd.options]
                if labels:
                    line += f" options: [{', '.join(labels)}]"
            existing_props_lines.append(line)
        existing_properties = ("Other properties on this project:\n" + "\n".join(existing_props_lines)) if existing_props_lines else ""

        # Build type-specific instructions
        existing_options = list(property_def.options) if hasattr(property_def, 'options') and property_def.options else []
        type_instructions = self._build_fill_type_instructions(ptype, property_def, existing_options, plot)

        # Build property description
        prop_desc = ""
        if property_def.config and isinstance(property_def.config, dict):
            desc = property_def.config.get("description", "")
            if desc:
                prop_desc = f"Description: {desc}"

        # Build system prompt
        system_prompt = AI_PROPERTY_FILL_SYSTEM.format(
            property_name=property_def.name,
            property_type=ptype,
            property_description=prop_desc,
            plot_name=plot.name or "",
            plot_goal=f"Goal: {plot.goal}" if plot.goal else "",
            plot_summary=f"Summary: {_summary[:300]}" if (_summary := getattr(plot, 'executive_summary', None) or getattr(plot, 'description', None) or "") else "",
            intent=getattr(plot, 'intent', None) or "general",
            existing_properties=existing_properties,
            type_instructions=type_instructions,
        )

        # Build user prompt with task list
        user_lines = ["Tasks to fill:"]
        for t in tasks_to_fill:
            task_ref = str(t.id)
            line = f"\n[{task_ref}] {t.title}"
            if t.description:
                line += f"\n   {t.description[:200]}"
            line += f"\n   Status: {t.status or 'todo'}"
            # Add existing property values as context
            if t.property_values:
                prop_vals = []
                for pv in t.property_values:
                    if str(pv.property_id) == str(property_def.id):
                        continue
                    pd = pv.property_definition
                    if not pd:
                        continue
                    val_str = None
                    if pv.value_text is not None:
                        val_str = pv.value_text
                    elif pv.value_number is not None:
                        val_str = str(pv.value_number)
                    elif pv.value_bool is not None:
                        val_str = str(pv.value_bool)
                    elif pv.value_date is not None:
                        val_str = str(pv.value_date)
                    elif pv.option:
                        val_str = pv.option.label
                    if val_str:
                        prop_vals.append(f"{pd.name}: {val_str}")
                if prop_vals:
                    line += f"\n   {' | '.join(prop_vals)}"
            user_lines.append(line)

        user_prompt = "\n".join(user_lines)

        # Make LLM call
        with track_usage() as tracker:
            result: AIFillResult = await fast_llm.generate_structured(
                system=system_prompt,
                user=user_prompt,
                output_model=AIFillResult,
                temperature=TEMP_CLASSIFICATION,
            )

        # Handle SELECT with proposed options
        created_options = None
        opt_map = {}         # label_lower/slug → option_id (for fuzzy matching)
        opt_details = {}     # str(option_id) → {id, value, label, color} (for response)

        if ptype in ("select", "multi_select"):
            if existing_options:
                # Build option map from existing options
                for o in existing_options:
                    opt_map[o.label.lower().strip()] = o.id
                    opt_map[o.value] = o.id
                    opt_details[str(o.id)] = {
                        "id": str(o.id), "value": o.value,
                        "label": o.label, "color": o.color,
                    }
            elif result.proposed_options:
                created_options = _create_select_options_from_labels(
                    result.proposed_options, property_def, db, opt_map, opt_details,
                )
                await db.flush()
            else:
                # No existing options and no proposed options — try to create from values
                unique_labels = []
                seen_lower = set()
                for fv in result.values:
                    if fv.value is not None:
                        label = str(fv.value).strip()
                        if label and label.lower() not in seen_lower:
                            seen_lower.add(label.lower())
                            unique_labels.append(label)
                if unique_labels:
                    created_options = _create_select_options_from_labels(
                        unique_labels, property_def, db, opt_map, opt_details,
                    )
                    await db.flush()
                else:
                    logger.warning(
                        f"[AI] Select property {property_def.name} has no options and AI proposed none — skipping fill"
                    )

        # Build set of existing multi-select entries to avoid duplicate inserts
        existing_ms_keys: set[tuple] = set()
        if ptype == "multi_select":
            for t in tasks_to_fill:
                for msv in (t.multi_select_values or []):
                    if str(msv.property_id) == str(property_def.id):
                        existing_ms_keys.add((t.id, msv.option_id))

        # Write values
        values_out = {}
        id_to_task = {str(t.id): t for t in tasks_to_fill}

        for fv in result.values:
            task = id_to_task.get(fv.id)
            if not task:
                continue

            raw_val = fv.value
            if raw_val is None:
                continue

            value_fields = {}
            value_data = {}
            use_multi_select = False

            if ptype == "select":
                matched_id = _fuzzy_match_option(str(raw_val), opt_map, strict=True) if opt_map else None
                if not matched_id:
                    continue
                value_fields["value_option_id"] = matched_id
                details = opt_details.get(str(matched_id), {})
                value_data = {"value": str(matched_id), "option": details}
            elif ptype == "multi_select":
                # Split comma-separated values and match each
                raw_parts = [v.strip() for v in str(raw_val).split(",") if v.strip()]
                matched_ids = []
                matched_details = []
                for part in raw_parts:
                    mid = _fuzzy_match_option(part, opt_map, strict=True) if opt_map else None
                    if mid and mid not in matched_ids:
                        matched_ids.append(mid)
                        matched_details.append(opt_details.get(str(mid), {}))
                if not matched_ids:
                    continue
                # Create MultiSelectValue junction records (skip existing)
                for mid in matched_ids:
                    if (task.id, mid) not in existing_ms_keys:
                        db.add(MultiSelectValue(
                            task_id=task.id,
                            property_id=property_def.id,
                            option_id=mid,
                        ))
                use_multi_select = True
                value_data = {"value": [str(m) for m in matched_ids], "options": matched_details}
            elif ptype == "text":
                value_fields["value_text"] = str(raw_val)
                value_data = {"value": str(raw_val), "text": str(raw_val)}
            elif ptype == "number":
                try:
                    cleaned = re.sub(r"[^\d.\-]", "", str(raw_val))
                    if not cleaned:
                        continue
                    num_val = float(cleaned)
                    # Clamp to NUMERIC(12,2) range: ±9,999,999,999.99
                    num_val = max(-9_999_999_999.99, min(9_999_999_999.99, num_val))
                    value_fields["value_number"] = num_val
                    value_data = {"value": num_val, "number": num_val}
                except (ValueError, TypeError):
                    continue
            elif ptype == "date":
                try:
                    date_val = date.fromisoformat(str(raw_val))
                    value_fields["value_date"] = date_val
                    value_data = {"value": str(date_val), "date": str(date_val)}
                except ValueError:
                    continue
            elif ptype == "checkbox":
                try:
                    bool_val = _coerce_checkbox_value(raw_val)
                    value_fields["value_bool"] = bool_val
                    value_data = {"value": bool_val, "bool": bool_val}
                except ValueError:
                    continue
            elif ptype == "url":
                value_fields["value_text"] = str(raw_val)
                value_data = {"value": str(raw_val), "url": str(raw_val)}
            else:
                continue

            if not use_multi_select:
                pv = PropertyValue(
                    task_id=task.id,
                    property_id=property_def.id,
                    **value_fields,
                )
                db.add(pv)
            values_out[str(task.id)] = value_data

        main_committed = False
        try:
            await db.flush()
            await db.commit()
            main_committed = True
        except Exception as db_err:
            # IntegrityError (concurrent fill), DataError (numeric overflow),
            # or any other DB issue — rollback and continue gracefully.
            await db.rollback()
            values_out = {}  # nothing was persisted
            created_options = None
            logger.warning(
                f"[AI] DB error during property fill for property_id={property_def.id}, "
                f"plot_id={plot.id}: {db_err!r}"
            )

        # Record usage — best-effort, only if main commit succeeded
        if main_committed:
            try:
                await record_llm_usage(
                    db, tracker=tracker,
                    model=fast_llm.model,
                    provider=fast_llm.provider,
                    request_type="ai_property_fill",
                    user_id=user_id, plot_id=plot.id,
                )
                await db.commit()
            except Exception:
                try:
                    await db.rollback()
                except Exception:
                    pass

        return {
            "created_options": created_options,
            "values": values_out,
            "total_filled": len(values_out),
            "total_skipped": len(tasks) - len(tasks_to_fill),
        }

    def _build_fill_type_instructions(self, ptype: str, prop_def, existing_options, plot) -> str:
        """Build type-specific instruction block for AI property fill."""
        prop_name = prop_def.name
        prop_desc = ""
        if prop_def.config and isinstance(prop_def.config, dict):
            prop_desc = prop_def.config.get("description", "")

        if ptype in ("select", "multi_select"):
            if existing_options:
                opts_str = ", ".join(o.label for o in existing_options)
                return (
                    f"Available options: {opts_str}\n"
                    "Pick the single best-matching option for each task. Consider the task's description, "
                    "status, and other properties when choosing. If the decision is close, prefer the option "
                    "that adds the most information (not the most generic one)."
                )
            else:
                return (
                    "First, propose 3-7 short option labels that create a meaningful categorization for "
                    "these tasks in this project. Options should be:\n"
                    "- Mutually exclusive (every task fits exactly one)\n"
                    "- Collectively exhaustive (covers all tasks)\n"
                    "- Domain-specific (not generic like \"Other\")\n"
                    "Then assign each task to the best option.\n"
                    "Return the proposed labels in the proposed_options field."
                )
        elif ptype == "text":
            return (
                f"Provide a concise, relevant text value (1-5 words preferred, max 10) for \"{prop_name}\".\n"
                "The value should add NEW information not already captured by the task title or description.\n"
                "BAD: Repeating the task title\n"
                f"GOOD: A specific detail, categorization, or note relevant to \"{prop_name}\""
            )
        elif ptype == "number":
            unit_hint = ""
            if prop_desc:
                unit_hint = f"The description suggests: \"{prop_desc}\".\n"
            return (
                f"Provide a numeric value for \"{prop_name}\".\n"
                f"{unit_hint}"
                "Values should be realistic and proportional across tasks — consider task complexity, "
                "scope, and description when estimating."
            )
        elif ptype == "checkbox":
            return (
                f"Evaluate each task against the criterion \"{prop_name}\""
                f"{' (' + prop_desc + ')' if prop_desc else ''}.\n"
                "Return true only when the task genuinely meets the criterion based on its description "
                "and context. Do not default to true/false — actually evaluate."
            )
        elif ptype == "date":
            start = getattr(plot, 'start_date', None)
            end = getattr(plot, 'target_date', None)
            timeline = ""
            if start or end:
                timeline = f"Consider the project timeline (start: {start or 'unset'}, end: {end or 'unset'}), "
            return (
                "Provide dates in YYYY-MM-DD format.\n"
                f"{timeline}task dependencies, and logical sequencing."
            )
        elif ptype == "url":
            return (
                f"Provide a valid URL for \"{prop_name}\".\n"
                "URLs must include the protocol (e.g., https://). "
                "Use real, plausible URLs relevant to each task's context.\n"
                "If no meaningful URL exists for a task, use the most relevant resource link."
            )
        else:
            return f"Provide an appropriate value for \"{prop_name}\" ({ptype})."
