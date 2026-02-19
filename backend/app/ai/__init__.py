"""
AI Module for Plot
===================
Single module handling all AI decomposition, planning, and generation.

Usage:
    from app.ai import engine

    # Generate a plot
    plot = await engine.generate_plot(db, workspace_id, user_id, prompt="Plan a wedding in Napa")

    # Update a plot
    diff = await engine.update_plot(db, plot_id, instruction="Change to Lake Tahoe")

    # Generate an attachment
    attachment = await engine.generate_attachment(db, task_id, user_id, attachment_type="spreadsheet", title="Venue Comparison")

    # Chat on a thread
    response = await engine.chat(db, thread_id, user_id, message="How should I approach this task?")
"""

from app.ai.engine import DecompositionEngine

engine = DecompositionEngine()

__all__ = ["engine"]
