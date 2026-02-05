"""
LLM Client
===========
Async wrapper around Anthropic API with structured output support.
Uses tool_use for reliable JSON extraction.
"""

import json
import logging
from typing import Type, TypeVar, AsyncIterator

import anthropic
from pydantic import BaseModel

from app.core.config import settings

logger = logging.getLogger("app.ai.client")

T = TypeVar("T", bound=BaseModel)

# Model selection — use configured model or default
DEFAULT_MODEL = "claude-sonnet-4-5-20250929"
FAST_MODEL = "claude-3-5-haiku-20241022"  # 3-5x faster, good for enrichment


class LLMClient:
    """
    Async Anthropic client with structured output via tool_use.

    Methods:
        generate()            → Raw text response
        generate_structured() → Parsed Pydantic model via tool_use
        generate_stream()     → Async text stream
    """

    def __init__(self, model: str | None = None, max_retries: int = 2, timeout: float = 60.0):
        api_key = settings.ANTHROPIC_API_KEY
        if not api_key:
            logger.warning("ANTHROPIC_API_KEY not set — AI features will fail")
        self.client = anthropic.AsyncAnthropic(
            api_key=api_key or "missing",
            timeout=timeout,  # Prevent hanging on slow LLM responses
        )
        self.model = model or DEFAULT_MODEL
        self.max_retries = max_retries

    async def generate(
        self,
        system: str,
        user: str,
        max_tokens: int = 8192,
        temperature: float = 0.7,
    ) -> str:
        """Generate a text response."""
        response = await self.client.messages.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return response.content[0].text

    async def generate_structured(
        self,
        system: str,
        user: str,
        output_model: Type[T],
        max_tokens: int = 16384,
        temperature: float = 0.4,
    ) -> T:
        """
        Generate structured output parsed into a Pydantic model.

        Uses Claude's tool_use with tool_choice="any" to force
        JSON output matching the model's schema. Most reliable
        method for structured generation.
        """
        schema = output_model.model_json_schema()

        # Clean schema for Claude tool_use (remove unsupported keys)
        cleaned_schema = self._clean_schema(schema)

        tool = {
            "name": "output",
            "description": f"Output the structured result as {output_model.__name__}",
            "input_schema": cleaned_schema,
        }

        for attempt in range(self.max_retries + 1):
            try:
                response = await self.client.messages.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    system=system,
                    messages=[{"role": "user", "content": user}],
                    tools=[tool],
                    tool_choice={"type": "tool", "name": "output"},
                )

                # Extract tool_use block
                for block in response.content:
                    if block.type == "tool_use" and block.name == "output":
                        return output_model.model_validate(block.input)

                raise ValueError("No tool_use block in response")

            except (anthropic.APIError, ValueError, Exception) as e:
                logger.warning(
                    f"Structured generation attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed: {type(e).__name__}: {e}"
                )
                if attempt == self.max_retries:
                    raise
                # Increase temperature slightly on retry for variety
                temperature = min(1.0, temperature + 0.1)

    async def generate_stream(
        self,
        system: str,
        user: str,
        max_tokens: int = 8192,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        """Stream text chunks as they arrive."""
        async with self.client.messages.stream(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        ) as stream:
            async for text in stream.text_stream:
                yield text

    def _clean_schema(self, schema: dict) -> dict:
        """
        Clean a Pydantic JSON schema for Claude tool_use compatibility.
        Removes unsupported keys like 'title', '$defs', 'default', etc.
        """
        if not isinstance(schema, dict):
            return schema

        cleaned = {}
        skip_keys = {"title", "$defs", "default"}

        for key, value in schema.items():
            if key in skip_keys:
                continue

            if key == "properties" and isinstance(value, dict):
                cleaned[key] = {
                    k: self._clean_schema(v) for k, v in value.items()
                }
            elif key == "items" and isinstance(value, dict):
                cleaned[key] = self._clean_schema(value)
            elif key == "anyOf" and isinstance(value, list):
                cleaned[key] = [
                    self._clean_schema(v) if isinstance(v, dict) else v
                    for v in value
                ]
            elif isinstance(value, dict):
                cleaned[key] = self._clean_schema(value)
            else:
                cleaned[key] = value

        # Resolve $ref references if $defs existed in original schema
        if "$defs" in schema:
            cleaned = self._resolve_refs(cleaned, schema["$defs"])

        return cleaned

    def _resolve_refs(self, schema: dict, defs: dict) -> dict:
        """Resolve $ref references inline."""
        if not isinstance(schema, dict):
            return schema

        if "$ref" in schema:
            ref_name = schema["$ref"].split("/")[-1]
            if ref_name in defs:
                return self._clean_schema(defs[ref_name])
            return schema

        resolved = {}
        for key, value in schema.items():
            if isinstance(value, dict):
                resolved[key] = self._resolve_refs(value, defs)
            elif isinstance(value, list):
                resolved[key] = [
                    self._resolve_refs(v, defs) if isinstance(v, dict) else v
                    for v in value
                ]
            else:
                resolved[key] = value

        return resolved


# Module-level singleton
llm = LLMClient()
