"""
Plot Duplication Helpers
========================
Shared logic for duplicating plots: properties, tasks, views.
Used by duplicate, template, and fork endpoints.
"""

import copy

from sqlalchemy import select, update

from app.models.task import Task, TaskDependency
from app.models.property_definition import PropertyDefinition
from app.models.select_option import SelectOption
from app.models.property_value import PropertyValue
from app.models.multi_select_value import MultiSelectValue
from app.services.key_generator import next_task_sequence
from app.lib.eager_loading import TASK_FOR_DUPLICATION


async def duplicate_properties(db, original_plot, new_plot_id):
    """Duplicate PropertyDefinitions + SelectOptions from one plot to another.

    Returns (propdef_id_map, option_id_map) for mapping old IDs to new IDs.
    """
    propdef_id_map: dict = {}
    option_id_map: dict = {}
    for orig_pd in (original_plot.property_definitions or []):
        new_pd = PropertyDefinition(
            plot_id=new_plot_id,
            name=orig_pd.name,
            slug=orig_pd.slug,
            property_type=orig_pd.property_type,
            icon=orig_pd.icon,
            color=orig_pd.color,
            is_required=orig_pd.is_required,
            is_system=orig_pd.is_system,
            system_key=orig_pd.system_key,
            order=orig_pd.order,
            config=orig_pd.config,
        )
        db.add(new_pd)
        await db.flush()
        propdef_id_map[orig_pd.id] = new_pd.id

        for orig_opt in (orig_pd.options or []):
            new_opt = SelectOption(
                property_id=new_pd.id,
                value=orig_opt.value,
                label=orig_opt.label,
                color=orig_opt.color,
                icon=orig_opt.icon,
                description=orig_opt.description,
                order=orig_opt.order,
                is_default=orig_opt.is_default,
                meta=orig_opt.meta,
            )
            db.add(new_opt)
            await db.flush()
            option_id_map[orig_opt.id] = new_opt.id

    return propdef_id_map, option_id_map


async def duplicate_tasks_with_deps(db, original_plot_id, new_plot_id, user_id, propdef_id_map, option_id_map, *, reset_status=False, strip_dates=False, strip_ai=False):
    """Duplicate tasks, property values, multi-select values, and task dependencies from one plot to another.

    Args:
        strip_ai: If True, clear ai_suggestions (used for public forks to prevent leaking private AI data).

    Returns the old_task_id -> new_task_id map.
    """
    result = await db.execute(
        select(Task)
        .options(*TASK_FOR_DUPLICATION)
        .where(Task.plot_id == original_plot_id, Task.trashed_at.is_(None))
        .order_by(Task.order)
    )
    orig_tasks = result.scalars().all()

    # Allocate sequence numbers for all duplicated tasks
    seqs = await next_task_sequence(db, new_plot_id, len(orig_tasks)) if orig_tasks else []

    task_id_map: dict = {}  # old_id -> new_id
    for idx, task in enumerate(orig_tasks):
        new_task = Task(
            title=task.title,
            description=task.description,
            status="todo" if reset_status else task.status,
            order=task.order,
            sequence_number=seqs[idx],
            start_date=None if strip_dates else task.start_date,
            due_date=None if strip_dates else task.due_date,
            settings=task.settings,
            ai_suggestions={} if strip_ai else task.ai_suggestions,
            ai_generated=task.ai_generated,
            plot_id=new_plot_id,
            created_by_id=user_id,
        )
        db.add(new_task)
        await db.flush()
        task_id_map[task.id] = new_task.id

        # Duplicate property values
        for pv in (task.property_values or []):
            new_prop_id = propdef_id_map.get(pv.property_id)
            if not new_prop_id:
                continue
            new_option_id = option_id_map.get(pv.value_option_id) if pv.value_option_id else None
            new_pv = PropertyValue(
                task_id=new_task.id,
                property_id=new_prop_id,
                value_text=pv.value_text,
                value_number=pv.value_number,
                value_date=None if strip_dates and pv.value_date else pv.value_date,
                value_bool=pv.value_bool,
                value_option_id=new_option_id,
                value_user_id=None if strip_dates else pv.value_user_id,
            )
            db.add(new_pv)

    # Second pass: set parent_task_id using task_id_map
    if task_id_map:
        for task in orig_tasks:
            if task.parent_task_id and task.parent_task_id in task_id_map:
                await db.execute(
                    update(Task)
                    .where(Task.id == task_id_map[task.id])
                    .values(parent_task_id=task_id_map[task.parent_task_id])
                )

    # Duplicate multi-select values
    if task_id_map:
        msv_result = await db.execute(
            select(MultiSelectValue).where(
                MultiSelectValue.task_id.in_(task_id_map.keys())
            )
        )
        for msv in msv_result.scalars().all():
            new_task_id = task_id_map.get(msv.task_id)
            new_prop_id = propdef_id_map.get(msv.property_id)
            new_opt_id = option_id_map.get(msv.option_id)
            if new_task_id and new_prop_id and new_opt_id:
                db.add(MultiSelectValue(
                    task_id=new_task_id,
                    property_id=new_prop_id,
                    option_id=new_opt_id,
                ))

    # Duplicate task dependencies
    if task_id_map:
        dep_result = await db.execute(
            select(TaskDependency).where(
                TaskDependency.task_id.in_(task_id_map.keys())
            )
        )
        for dep in dep_result.scalars().all():
            new_task_id = task_id_map.get(dep.task_id)
            new_dep_id = task_id_map.get(dep.depends_on_id)
            if new_task_id and new_dep_id:
                db.add(TaskDependency(task_id=new_task_id, depends_on_id=new_dep_id))

    return task_id_map


def remap_views(views: list | None, propdef_id_map: dict, option_id_map: dict | None = None) -> list | None:
    """Remap property definition and option UUIDs in view configurations after duplication.

    Handles groupBy ('prop:{uuid}'), properties visibility keys, sort fields,
    and custom property filter keys + option ID values.
    """
    if not views:
        return views
    remapped = copy.deepcopy(views)
    str_prop_map = {str(old): str(new) for old, new in propdef_id_map.items()}
    str_opt_map = {str(old): str(new) for old, new in option_id_map.items()} if option_id_map else {}
    for view in remapped:
        config = view.get("config") or {}
        settings = config.get("settings") or {}
        # Remap groupBy: "prop:{old_id}" -> "prop:{new_id}"
        group_by = settings.get("groupBy", "")
        if isinstance(group_by, str) and group_by.startswith("prop:"):
            old_id = group_by[5:]
            if old_id in str_prop_map:
                settings["groupBy"] = f"prop:{str_prop_map[old_id]}"
        # Remap properties visibility keys
        props = settings.get("properties")
        if isinstance(props, dict):
            new_props = {}
            for k, v in props.items():
                new_props[str_prop_map.get(k, k)] = v
            settings["properties"] = new_props
        # Remap sort field: "prop:{old_id}" -> "prop:{new_id}"
        sort = config.get("sort")
        if sort and isinstance(sort.get("field"), str) and sort["field"].startswith("prop:"):
            old_id = sort["field"][5:]
            if old_id in str_prop_map:
                sort["field"] = f"prop:{str_prop_map[old_id]}"
        # Remap custom property filters: keys (property IDs) + values (option IDs)
        filters = config.get("filters") or {}
        custom_filters = filters.get("customProperties")
        if isinstance(custom_filters, dict):
            new_custom = {}
            for k, v in custom_filters.items():
                new_key = str_prop_map.get(k, k)
                # Remap option IDs in filter values (typically lists of option UUIDs)
                if str_opt_map and isinstance(v, list):
                    new_custom[new_key] = [str_opt_map.get(item, item) if isinstance(item, str) else item for item in v]
                else:
                    new_custom[new_key] = v
            filters["customProperties"] = new_custom
    return remapped
