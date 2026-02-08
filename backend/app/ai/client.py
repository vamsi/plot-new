"""
LLM Client
===========
Async wrapper around Anthropic and OpenAI-compatible APIs with structured output support.
Uses tool_use / function calling for reliable JSON extraction.

Provider is selected via LLM_PROVIDER env var ("anthropic" or "openai").
"""

import json
import logging
from typing import Type, TypeVar, AsyncIterator

import anthropic
import openai
from pydantic import BaseModel

from app.core.config import settings

logger = logging.getLogger("app.ai.client")

T = TypeVar("T", bound=BaseModel)

# Anthropic model defaults
ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-4-5-20250929"
ANTHROPIC_FAST_MODEL = "claude-3-5-haiku-20241022"


class LLMClient:
    """
    Async LLM client with structured output via tool_use / function calling.

    Methods:
        generate()            → Raw text response
        generate_structured() → Parsed Pydantic model via tool_use / function calling
        generate_stream()     → Async text stream
        generate_chat()       → Multi-turn conversation (text response)
    """

    def __init__(self, model: str | None = None, max_retries: int = 2, timeout: float = 60.0):
        self.provider = settings.LLM_PROVIDER.lower()
        self.max_retries = max_retries

        if self.provider == "openai":
            api_key = settings.OPENAI_API_KEY
            if not api_key:
                logger.warning("OPENAI_API_KEY not set — AI features will fail")
            client_kwargs = {
                "api_key": api_key or "missing",
                "timeout": timeout,
            }
            if settings.OPENAI_BASE_URL:
                client_kwargs["base_url"] = settings.OPENAI_BASE_URL
            self.openai_client = openai.AsyncOpenAI(**client_kwargs)
            self.model = model or settings.OPENAI_MODEL
        else:
            api_key = settings.ANTHROPIC_API_KEY
            if not api_key:
                logger.warning("ANTHROPIC_API_KEY not set — AI features will fail")
            self.anthropic_client = anthropic.AsyncAnthropic(
                api_key=api_key or "missing",
                timeout=timeout,
            )
            self.model = model or ANTHROPIC_DEFAULT_MODEL

    # -------------------------------------------------------------------------
    # generate() → Raw text
    # -------------------------------------------------------------------------

    async def generate(
        self,
        system: str,
        user: str,
        max_tokens: int = 8192,
        temperature: float = 0.7,
    ) -> str:
        """Generate a text response."""
        if self.provider == "openai":
            return await self._generate_openai(system, user, max_tokens, temperature)
        return await self._generate_anthropic(system, user, max_tokens, temperature)

    async def _generate_anthropic(self, system, user, max_tokens, temperature) -> str:
        response = await self.anthropic_client.messages.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return response.content[0].text

    async def _generate_openai(self, system, user, max_tokens, temperature) -> str:
        response = await self.openai_client.chat.completions.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        )
        return response.choices[0].message.content

    # -------------------------------------------------------------------------
    # generate_structured() → Parsed Pydantic model
    # -------------------------------------------------------------------------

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

        Anthropic: tool_use with tool_choice="any"
        OpenAI: function calling with tool_choice
        """
        if self.provider == "openai":
            return await self._structured_openai(system, user, output_model, max_tokens, temperature)
        return await self._structured_anthropic(system, user, output_model, max_tokens, temperature)

    async def _structured_anthropic(self, system, user, output_model, max_tokens, temperature):
        schema = output_model.model_json_schema()
        cleaned_schema = self._clean_schema(schema)

        tool = {
            "name": "output",
            "description": f"Output the structured result as {output_model.__name__}",
            "input_schema": cleaned_schema,
        }

        for attempt in range(self.max_retries + 1):
            try:
                response = await self.anthropic_client.messages.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    system=system,
                    messages=[{"role": "user", "content": user}],
                    tools=[tool],
                    tool_choice={"type": "tool", "name": "output"},
                )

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
                temperature = min(1.0, temperature + 0.1)

    async def _structured_openai(self, system, user, output_model, max_tokens, temperature):
        schema = output_model.model_json_schema()

        tool = {
            "type": "function",
            "function": {
                "name": "output",
                "description": f"Output the structured result as {output_model.__name__}",
                "parameters": schema,
            },
        }

        for attempt in range(self.max_retries + 1):
            try:
                response = await self.openai_client.chat.completions.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    messages=[
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    tools=[tool],
                    tool_choice={"type": "function", "function": {"name": "output"}},
                )

                msg = response.choices[0].message
                if msg.tool_calls:
                    args = msg.tool_calls[0].function.arguments
                    parsed = json.loads(args) if isinstance(args, str) else args
                    return output_model.model_validate(parsed)

                # Fallback: try parsing the message content as JSON directly
                if msg.content:
                    try:
                        parsed = json.loads(msg.content)
                        return output_model.model_validate(parsed)
                    except (json.JSONDecodeError, Exception):
                        pass

                raise ValueError("No tool call or parseable JSON in response")

            except (openai.APIError, ValueError, Exception) as e:
                logger.warning(
                    f"Structured generation attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed: {type(e).__name__}: {e}"
                )
                if attempt == self.max_retries:
                    raise
                temperature = min(1.0, temperature + 0.1)

    # -------------------------------------------------------------------------
    # generate_stream() → Async text stream
    # -------------------------------------------------------------------------

    async def generate_stream(
        self,
        system: str,
        user: str,
        max_tokens: int = 8192,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        """Stream text chunks as they arrive."""
        if self.provider == "openai":
            async for chunk in self._stream_openai(system, user, max_tokens, temperature):
                yield chunk
        else:
            async for chunk in self._stream_anthropic(system, user, max_tokens, temperature):
                yield chunk

    async def _stream_anthropic(self, system, user, max_tokens, temperature):
        async with self.anthropic_client.messages.stream(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=[{"role": "user", "content": user}],
        ) as stream:
            async for text in stream.text_stream:
                yield text

    async def _stream_openai(self, system, user, max_tokens, temperature):
        stream = await self.openai_client.chat.completions.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content

    # -------------------------------------------------------------------------
    # generate_chat() → Multi-turn conversation (text response)
    # -------------------------------------------------------------------------

    async def generate_chat(
        self,
        system: str,
        messages: list[dict],
        max_tokens: int = 2048,
        temperature: float = 0.7,
    ) -> str:
        """
        Multi-turn chat. Accepts a list of {"role": ..., "content": ...} messages.

        Anthropic: system is a separate param.
        OpenAI: system is prepended as the first message.
        """
        if self.provider == "openai":
            return await self._chat_openai(system, messages, max_tokens, temperature)
        return await self._chat_anthropic(system, messages, max_tokens, temperature)

    async def _chat_anthropic(self, system, messages, max_tokens, temperature) -> str:
        response = await self.anthropic_client.messages.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system,
            messages=messages,
        )
        return response.content[0].text

    async def _chat_openai(self, system, messages, max_tokens, temperature) -> str:
        openai_messages = [{"role": "system", "content": system}] + messages
        response = await self.openai_client.chat.completions.create(
            model=self.model,
            max_tokens=max_tokens,
            temperature=temperature,
            messages=openai_messages,
        )
        return response.choices[0].message.content

    # -------------------------------------------------------------------------
    # Schema cleaning (Anthropic-specific)
    # -------------------------------------------------------------------------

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
