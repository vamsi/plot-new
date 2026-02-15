"""
Graph Utilities
===============
Dependency DAG operations and scheduling algorithm.
"""

from datetime import date, timedelta

import networkx as nx


def build_dag(card_ids: list[str], dependencies: list[tuple[str, str]]) -> nx.DiGraph:
    """
    Build a directed acyclic graph from card dependencies.

    Args:
        card_ids: List of all card IDs
        dependencies: List of (card_id, depends_on_id) tuples
                     meaning card_id is blocked by depends_on_id.
                     Edge direction: depends_on_id → card_id

    Returns:
        nx.DiGraph with edges from blocker → blocked
    """
    G = nx.DiGraph()
    G.add_nodes_from(card_ids)

    for card_id, depends_on_id in dependencies:
        if depends_on_id in G.nodes and card_id in G.nodes:
            G.add_edge(depends_on_id, card_id)

    # Remove cycles if any exist (shouldn't happen with good generation)
    if not nx.is_directed_acyclic_graph(G):
        cycles = list(nx.simple_cycles(G))
        for cycle in cycles:
            # Remove last edge in cycle (least disruptive)
            if len(cycle) >= 2:
                G.remove_edge(cycle[-1], cycle[0])

    return G


def topological_schedule(
    G: nx.DiGraph,
    estimates: dict[str, float],
    plan_start: date,
    skip_weekends: bool = True,
    hours_per_day: float | None = None,
) -> dict[str, dict]:
    """
    Schedule cards respecting dependencies.

    Returns:
        {card_id: {"start_day": int, "end_day": int, "due_date": str}}
        where start_day/end_day are offsets from plan_start (0-based).
    """
    if hours_per_day is None:
        from app.ai.config import HOURS_PER_WORKDAY
        hours_per_day = HOURS_PER_WORKDAY

    if not G.nodes:
        return {}

    sorted_ids = list(nx.topological_sort(G))
    schedule = {}
    finish_days: dict[str, int] = {}  # card_id → day offset when it finishes

    for card_id in sorted_ids:
        hours = estimates.get(card_id, 4.0)
        work_days = max(1, round(hours / hours_per_day))

        # Start after all blockers finish
        predecessors = list(G.predecessors(card_id))
        if predecessors:
            blocker_finish_days = [
                finish_days[p] for p in predecessors if p in finish_days
            ]
            start_day = max(blocker_finish_days) + 1 if blocker_finish_days else 0
        else:
            start_day = 0

        end_day = start_day + work_days - 1

        # Calculate actual calendar date
        due_date = add_workdays(plan_start, end_day, skip_weekends)

        schedule[card_id] = {
            "start_day": start_day,
            "end_day": end_day,
            "due_date": due_date,
        }
        finish_days[card_id] = end_day

    return schedule


def critical_path(G: nx.DiGraph, estimates: dict[str, float]) -> list[str]:
    """
    Find the critical path — longest weighted path through the DAG.
    Returns list of card IDs on the critical path.
    """
    if not G.nodes:
        return []

    topo_order = list(nx.topological_sort(G))
    dist: dict[str, float] = {n: 0.0 for n in G.nodes}
    predecessor: dict[str, str | None] = {n: None for n in G.nodes}

    for node in topo_order:
        node_weight = estimates.get(node, 0)
        for succ in G.successors(node):
            new_dist = dist[node] + node_weight
            if new_dist > dist[succ]:
                dist[succ] = new_dist
                predecessor[succ] = node

    if not dist:
        return []

    end_node = max(dist, key=dist.get)
    path = []
    current = end_node
    while current is not None:
        path.append(current)
        current = predecessor[current]
    path.reverse()

    return path


def validate_dag(G: nx.DiGraph) -> list[str]:
    """Validate the dependency graph. Returns list of issues."""
    issues = []

    if not nx.is_directed_acyclic_graph(G):
        issues.append("Dependency graph contains cycles")

    # Check for orphan nodes (no edges at all) — not necessarily an issue
    roots = [n for n in G.nodes if G.in_degree(n) == 0]
    if not roots:
        issues.append("No root cards (every card has blockers — potential deadlock)")

    # Self-loops
    for n in G.nodes:
        if G.has_edge(n, n):
            issues.append(f"Card has self-dependency: {n}")

    return issues


def add_workdays(start: date, workdays: int, skip_weekends: bool) -> date:
    """Add N workdays to start date."""
    if not skip_weekends or workdays == 0:
        return start + timedelta(days=workdays)

    current = start
    added = 0
    while added < workdays:
        current += timedelta(days=1)
        if current.weekday() < 5:  # Mon-Fri
            added += 1

    return current
