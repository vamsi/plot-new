"""LLM-related models for tracking AI usage."""
from sqlalchemy import Column, String, Integer, BigInteger, ForeignKey, Numeric
from sqlalchemy.orm import relationship

from app.models.base import BaseModel, uuid_fk_type, json_type


class LLMUsage(BaseModel):
    """Track LLM API usage for billing and analytics."""

    __tablename__ = "llm_usage"

    # Model info
    model = Column(String(50), nullable=False)
    provider = Column(String(50), nullable=False)  # openai, anthropic, etc.

    # Token counts
    input_tokens = Column(Integer, nullable=False, default=0)
    output_tokens = Column(Integer, nullable=False, default=0)
    total_tokens = Column(Integer, nullable=False, default=0)

    # Cost (in USD cents for precision)
    cost_cents = Column(Integer, nullable=True)

    # Request metadata
    request_type = Column(String(50), nullable=True)  # plot_generation, chat, artifact, etc.
    latency_ms = Column(Integer, nullable=False, default=0)
    extra_data = Column(json_type, default=lambda: {})

    # Foreign keys
    user_id = Column(uuid_fk_type, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    thread_id = Column(uuid_fk_type, ForeignKey("threads.id", ondelete="SET NULL"), nullable=True)
    message_id = Column(uuid_fk_type, ForeignKey("messages.id", ondelete="SET NULL"), nullable=True)
    plot_id = Column(uuid_fk_type, ForeignKey("plots.id", ondelete="SET NULL"), nullable=True, index=True)
    task_id = Column(uuid_fk_type, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)

    # Relationships
    user = relationship("User")
    thread = relationship("Thread")
    message = relationship("Message")
    plot = relationship("Plot")
    task = relationship("Task")


class LLMPromptTemplate(BaseModel):
    """Store reusable prompt templates."""

    __tablename__ = "llm_prompt_templates"

    name = Column(String(100), nullable=False)
    slug = Column(String(50), unique=True, nullable=False)
    description = Column(String(500), nullable=True)

    # Template content
    system_prompt = Column(String, nullable=True)
    user_prompt_template = Column(String, nullable=False)

    # Configuration
    model = Column(String(50), default="gpt-4")
    temperature = Column(Numeric(3, 2), default=0.7)
    max_tokens = Column(Integer, nullable=True)

    # Metadata
    category = Column(String(50), nullable=True)  # plot, artifact, chat, etc.
    variables = Column(json_type, default=lambda: [])  # List of required variables
    extra_data = Column(json_type, default=lambda: {})
