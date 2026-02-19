"""
Title generator for plot creation.

This module generates creative plot titles based on the goal prompt.
It will be replaced with actual AI generation later.
"""
import random
from typing import List


# Title templates organized by category
TITLE_TEMPLATES = {
    "general": [
        "Project: {topic}",
        "{topic} Master Plan",
        "{topic} Blueprint",
        "{topic} Roadmap",
        "Operation {topic}",
        "{topic} Initiative",
        "{topic} Strategy",
        "The {topic} Plan",
        "{topic} Action Plan",
        "{topic} Game Plan",
    ],
    "wedding": [
        "Our Perfect Day",
        "Dream Wedding",
        "Love Story Celebration",
        "Together Forever",
        "Wedding Bells",
        "The Big Day",
        "Happily Ever After",
        "Our Love Story",
        "Wedding Dreams",
        "A Day to Remember",
    ],
    "software": [
        "{topic} App Launch",
        "Building {topic}",
        "{topic} Development",
        "Code: {topic}",
        "{topic} Tech Stack",
        "Ship {topic}",
        "{topic} v1.0",
        "Launch: {topic}",
        "Creating {topic}",
        "{topic} Platform",
    ],
    "event": [
        "{topic} Event",
        "Epic {topic}",
        "{topic} Celebration",
        "The Great {topic}",
        "{topic} Gathering",
        "{topic} Experience",
        "Unforgettable {topic}",
        "{topic} Extravaganza",
    ],
    "travel": [
        "Adventure: {topic}",
        "{topic} Journey",
        "Escape to {topic}",
        "{topic} Expedition",
        "Wanderlust: {topic}",
        "{topic} Getaway",
        "Exploring {topic}",
        "{topic} Adventure",
    ],
    "business": [
        "{topic} Launch",
        "{topic} Venture",
        "Building {topic}",
        "{topic} Growth Plan",
        "{topic} Business Plan",
        "Startup: {topic}",
        "{topic} Enterprise",
        "{topic} Success Plan",
    ],
    "home": [
        "{topic} Home Project",
        "Home: {topic}",
        "{topic} Makeover",
        "Project Home: {topic}",
        "{topic} Renovation",
        "Dream Home: {topic}",
    ],
}

# Keywords to detect categories
CATEGORY_KEYWORDS = {
    "wedding": ["wedding", "marry", "marriage", "bride", "groom", "engagement"],
    "software": ["app", "software", "website", "platform", "system", "api", "code", "develop", "build an app", "create a website"],
    "event": ["event", "party", "conference", "meetup", "gathering", "celebration", "festival", "concert"],
    "travel": ["travel", "trip", "vacation", "holiday", "visit", "tour", "journey", "adventure"],
    "business": ["business", "startup", "company", "launch", "venture", "enterprise", "store", "shop"],
    "home": ["house", "home", "apartment", "move", "relocat", "renovate", "remodel", "decor"],
}

# Action words to extract from goals
ACTION_WORDS = ["plan", "build", "create", "launch", "organize", "design", "develop", "start", "prepare"]


def generate_plot_title(goal: str) -> str:
    """
    Generate a creative plot title based on the goal.

    Args:
        goal: The user's goal description

    Returns:
        A creative title for the plot
    """
    goal_lower = goal.lower()

    # Detect category
    category = "general"
    for cat, keywords in CATEGORY_KEYWORDS.items():
        if any(kw in goal_lower for kw in keywords):
            category = cat
            break

    # Extract topic from goal
    topic = _extract_topic(goal)

    # Get templates for the category
    templates = TITLE_TEMPLATES.get(category, TITLE_TEMPLATES["general"])

    # Pick a random template
    template = random.choice(templates)

    # Format the title
    title = template.format(topic=topic)

    # Ensure title isn't too long
    if len(title) > 50:
        title = title[:47] + "..."

    return title


def _extract_topic(goal: str) -> str:
    """Extract a short topic phrase from the goal."""
    # Remove common action words from the beginning
    words = goal.split()

    # Skip leading action words
    start_idx = 0
    for i, word in enumerate(words):
        if word.lower() in ACTION_WORDS or word.lower() in ["my", "a", "an", "the", "i", "want", "to", "need"]:
            start_idx = i + 1
        else:
            break

    # Take the next 2-4 meaningful words
    topic_words = words[start_idx:start_idx + 4]

    if not topic_words:
        topic_words = words[:3]  # Fallback to first words

    # Clean up and capitalize
    topic = " ".join(topic_words)

    # Remove trailing punctuation
    topic = topic.rstrip(".,!?;:")

    # Capitalize first letter of each word
    topic = topic.title()

    # Keep it short
    if len(topic) > 30:
        topic = topic[:27] + "..."

    return topic if topic else "My Project"


def generate_plot_description(goal: str) -> str:
    """
    Generate a description for the plot.

    Args:
        goal: The user's goal description

    Returns:
        A description for the plot
    """
    prefixes = [
        "A comprehensive plan to",
        "Your roadmap to",
        "Step-by-step guide to",
        "Everything you need to",
        "The complete plan for",
        "Your strategy to",
    ]

    # Clean up the goal
    goal_clean = goal.strip()
    if goal_clean[0].isupper():
        goal_clean = goal_clean[0].lower() + goal_clean[1:]

    # Remove trailing punctuation
    goal_clean = goal_clean.rstrip(".,!?")

    prefix = random.choice(prefixes)
    description = f"{prefix} {goal_clean}."

    return description
