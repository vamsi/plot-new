"""
Sample task generator for plot creation.

This module generates randomized placeholder tasks when a plot is created.
It will be replaced with actual AI generation later.
"""
import random
from typing import List
from uuid import UUID


# Using string values directly to avoid circular imports
STATUS_TODO = "todo"
STATUS_IN_PROGRESS = "in_progress"
PRIORITY_URGENT = "urgent"
PRIORITY_HIGH = "high"
PRIORITY_MEDIUM = "medium"
PRIORITY_LOW = "low"

PRIORITIES = [PRIORITY_URGENT, PRIORITY_HIGH, PRIORITY_MEDIUM, PRIORITY_LOW]
PRIORITY_WEIGHTS = [0.1, 0.3, 0.4, 0.2]  # Weighted distribution


def _random_priority() -> str:
    """Get a random priority with realistic distribution."""
    return random.choices(PRIORITIES, weights=PRIORITY_WEIGHTS)[0]


def _random_status() -> str:
    """Mostly todo, occasionally in_progress."""
    return STATUS_IN_PROGRESS if random.random() < 0.15 else STATUS_TODO


def generate_sample_tasks(goal: str, plot_id: UUID, user_id: UUID, slug_to_option_id: dict | None = None) -> List[dict]:
    """
    Generate randomized sample tasks based on the goal.

    This is a placeholder that will be replaced with AI generation.
    slug_to_option_id maps grouping option slugs to their UUID SelectOption IDs.
    Returns task dicts with 'grouping_slug' and 'priority' fields extracted
    separately (not passed to Task()) — caller handles these via property system.
    """
    goal_lower = goal.lower()
    tasks = []

    # Planning group tasks - pick 2-4 randomly
    planning_tasks = _get_planning_tasks(goal, plot_id, user_id)
    tasks.extend(random.sample(planning_tasks, min(len(planning_tasks), random.randint(2, 4))))

    # Preparation group tasks - pick 2-3 randomly
    prep_tasks = _get_preparation_tasks(goal, plot_id, user_id)
    tasks.extend(random.sample(prep_tasks, min(len(prep_tasks), random.randint(2, 3))))

    # Execution group tasks - pick 2-4 randomly
    exec_tasks = _get_execution_tasks(goal, plot_id, user_id)
    tasks.extend(random.sample(exec_tasks, min(len(exec_tasks), random.randint(2, 4))))

    # Review group tasks - pick 1-2 randomly
    review_tasks = _get_review_tasks(goal, plot_id, user_id)
    tasks.extend(random.sample(review_tasks, min(len(review_tasks), random.randint(1, 2))))

    # Add context-specific tasks based on goal keywords
    if "wedding" in goal_lower:
        wedding_tasks = _wedding_tasks(plot_id, user_id)
        tasks.extend(random.sample(wedding_tasks, min(len(wedding_tasks), random.randint(2, 4))))

    if "app" in goal_lower or "software" in goal_lower or "website" in goal_lower:
        software_tasks = _software_tasks(plot_id, user_id)
        tasks.extend(random.sample(software_tasks, min(len(software_tasks), random.randint(2, 4))))

    if "event" in goal_lower or "party" in goal_lower or "conference" in goal_lower:
        event_tasks = _event_tasks(plot_id, user_id)
        tasks.extend(random.sample(event_tasks, min(len(event_tasks), random.randint(2, 3))))

    if "move" in goal_lower or "relocat" in goal_lower or "house" in goal_lower:
        moving_tasks = _moving_tasks(plot_id, user_id)
        tasks.extend(random.sample(moving_tasks, min(len(moving_tasks), random.randint(2, 3))))

    # Assign order numbers within each group
    group_orders = {"planning": 0, "preparation": 0, "execution": 0, "review": 0}
    for t in tasks:
        group_slug = t["group"]
        t["order"] = group_orders[group_slug]
        group_orders[group_slug] += 1

    # Extract group slug for PropertyValue creation (handled by caller)
    for t in tasks:
        t["grouping_slug"] = t.pop("group")

    return tasks


def _get_planning_tasks(goal: str, plot_id: UUID, user_id: UUID) -> List[dict]:
    """Get pool of planning phase tasks."""
    templates = [
        ("Define project scope and objectives", f"Clearly outline what needs to be achieved: {goal}"),
        ("Create detailed timeline", "Break down the project into milestones with deadlines"),
        ("Identify required resources", "List all resources, tools, and people needed"),
        ("Set budget allocations", "Determine how funds will be distributed across phases"),
        ("Research best practices", "Study similar projects and learn from their approaches"),
        ("Define success criteria", "Establish measurable goals to track progress"),
        ("Identify stakeholders", "List everyone who needs to be involved or informed"),
        ("Risk assessment", "Identify potential obstacles and mitigation strategies"),
        ("Create communication plan", "Define how updates will be shared with the team"),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": "planning",
            "status": _random_status(),
            "priority": _random_priority(),
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc in templates
    ]


def _get_preparation_tasks(goal: str, plot_id: UUID, user_id: UUID) -> List[dict]:
    """Get pool of preparation phase tasks."""
    templates = [
        ("Set up project infrastructure", "Prepare all necessary tools and systems"),
        ("Gather materials and resources", "Collect all required materials for the project"),
        ("Assemble the team", "Bring together the right people for each task"),
        ("Create documentation templates", "Prepare standard formats for tracking progress"),
        ("Set up communication channels", "Establish where and how the team will communicate"),
        ("Secure necessary approvals", "Get sign-off from stakeholders before proceeding"),
        ("Order supplies and equipment", "Purchase or rent everything needed"),
        ("Schedule key meetings", "Book time with important participants"),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": "preparation",
            "status": _random_status(),
            "priority": _random_priority(),
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc in templates
    ]


def _get_execution_tasks(goal: str, plot_id: UUID, user_id: UUID) -> List[dict]:
    """Get pool of execution phase tasks."""
    templates = [
        ("Begin main execution phase", "Start working on the core artifacts"),
        ("Monitor progress and adjust", "Track progress and make necessary adjustments"),
        ("Complete primary artifacts", "Finish the main outputs of the project"),
        ("Coordinate with stakeholders", "Keep everyone aligned and informed"),
        ("Address blockers promptly", "Resolve issues as they arise"),
        ("Document progress", "Keep records of what's been accomplished"),
        ("Manage timeline", "Ensure the project stays on schedule"),
        ("Handle change requests", "Evaluate and implement approved changes"),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": "execution",
            "status": STATUS_TODO,
            "priority": _random_priority(),
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc in templates
    ]


def _get_review_tasks(goal: str, plot_id: UUID, user_id: UUID) -> List[dict]:
    """Get pool of review phase tasks."""
    templates = [
        ("Quality check and testing", "Review artifacts and test for quality"),
        ("Final review and completion", "Complete final checks and mark project as done"),
        ("Gather feedback", "Collect input from stakeholders on the results"),
        ("Document lessons learned", "Record what worked well and what could improve"),
        ("Celebrate success", "Acknowledge the team's hard work and achievements"),
        ("Archive project materials", "Store all documents for future reference"),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": "review",
            "status": STATUS_TODO,
            "priority": _random_priority(),
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc in templates
    ]


def _wedding_tasks(plot_id: UUID, user_id: UUID) -> List[dict]:
    """Wedding-specific sample tasks."""
    templates = [
        ("Book venue", "Research and book the perfect wedding venue", "planning", PRIORITY_URGENT),
        ("Hire photographer", "Find and book a professional wedding photographer", "preparation", PRIORITY_HIGH),
        ("Send invitations", "Design and send out wedding invitations", "preparation", PRIORITY_HIGH),
        ("Choose catering", "Select menu and book catering service", "preparation", PRIORITY_HIGH),
        ("Book florist", "Choose flowers and arrangements", "preparation", PRIORITY_MEDIUM),
        ("Arrange transportation", "Book cars for wedding party", "preparation", PRIORITY_MEDIUM),
        ("Plan honeymoon", "Research and book honeymoon destination", "planning", PRIORITY_MEDIUM),
        ("Dress/suit fitting", "Final fittings for wedding attire", "execution", PRIORITY_HIGH),
        ("Create seating chart", "Organize guest seating arrangements", "execution", PRIORITY_MEDIUM),
        ("Rehearsal dinner", "Plan and coordinate rehearsal dinner", "execution", PRIORITY_HIGH),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": phase,
            "status": _random_status(),
            "priority": priority,
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc, phase, priority in templates
    ]


def _software_tasks(plot_id: UUID, user_id: UUID) -> List[dict]:
    """Software/app/website-specific sample tasks."""
    templates = [
        ("Design UI/UX mockups", "Create wireframes and design mockups", "planning", PRIORITY_HIGH),
        ("Set up development environment", "Configure development tools and repositories", "preparation", PRIORITY_HIGH),
        ("Implement core features", "Build the main functionality", "execution", PRIORITY_URGENT),
        ("Write unit tests", "Create automated tests for code quality", "execution", PRIORITY_HIGH),
        ("Set up CI/CD pipeline", "Automate build and deployment process", "preparation", PRIORITY_MEDIUM),
        ("Create database schema", "Design and implement data models", "planning", PRIORITY_HIGH),
        ("Implement authentication", "Build user login and security features", "execution", PRIORITY_URGENT),
        ("Performance optimization", "Improve speed and efficiency", "review", PRIORITY_MEDIUM),
        ("Security audit", "Review code for vulnerabilities", "review", PRIORITY_HIGH),
        ("User acceptance testing", "Have real users test the application", "review", PRIORITY_HIGH),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": phase,
            "status": _random_status(),
            "priority": priority,
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc, phase, priority in templates
    ]


def _event_tasks(plot_id: UUID, user_id: UUID) -> List[dict]:
    """Event/party/conference-specific sample tasks."""
    templates = [
        ("Book venue", "Reserve location for the event", "planning", PRIORITY_URGENT),
        ("Create guest list", "Compile list of attendees", "planning", PRIORITY_HIGH),
        ("Send invitations", "Design and distribute invitations", "preparation", PRIORITY_HIGH),
        ("Arrange catering", "Select menu and book food service", "preparation", PRIORITY_HIGH),
        ("Plan entertainment", "Book speakers, performers, or activities", "preparation", PRIORITY_MEDIUM),
        ("Set up registration", "Create sign-up system for attendees", "preparation", PRIORITY_MEDIUM),
        ("Coordinate volunteers", "Recruit and assign event helpers", "execution", PRIORITY_MEDIUM),
        ("Event day logistics", "Manage setup and flow on the day", "execution", PRIORITY_URGENT),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": phase,
            "status": _random_status(),
            "priority": priority,
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc, phase, priority in templates
    ]


def _moving_tasks(plot_id: UUID, user_id: UUID) -> List[dict]:
    """Moving/relocation-specific sample tasks."""
    templates = [
        ("Research new location", "Explore neighborhoods and amenities", "planning", PRIORITY_HIGH),
        ("Get moving quotes", "Compare prices from moving companies", "planning", PRIORITY_HIGH),
        ("Declutter and donate", "Sort items and donate what's not needed", "preparation", PRIORITY_MEDIUM),
        ("Pack non-essentials", "Box up items not needed immediately", "preparation", PRIORITY_MEDIUM),
        ("Update address", "Notify banks, subscriptions, and contacts", "preparation", PRIORITY_HIGH),
        ("Transfer utilities", "Set up electricity, water, internet at new place", "preparation", PRIORITY_URGENT),
        ("Moving day", "Supervise the move and transport belongings", "execution", PRIORITY_URGENT),
        ("Unpack essentials", "Set up bedroom, kitchen, and bathroom first", "execution", PRIORITY_HIGH),
        ("Explore neighborhood", "Find grocery stores, restaurants, services", "review", PRIORITY_LOW),
    ]

    return [
        {
            "title": title,
            "description": desc,
            "group": phase,
            "status": _random_status(),
            "priority": priority,
            "order": 0,
            "plot_id": plot_id,
            "created_by_id": user_id,
            "ai_generated": True,
        }
        for title, desc, phase, priority in templates
    ]
