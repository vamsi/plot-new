"""
LLM Client
===========
Async wrapper around Anthropic and OpenAI-compatible APIs with structured output support.
Uses tool_use / function calling for reliable JSON extraction.

Provider is selected via LLM_PROVIDER env var ("anthropic" or "openai").
"""

import asyncio
import contextvars
import json
import logging
import random
import re
import time
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Callable, Type, TypeVar, AsyncIterator, Generator

import anthropic
import openai
from pydantic import BaseModel

from app.core.config import settings

# NOTE: cost_cents_to_credits and debit_credits are imported inline inside
# record_llm_usage() to avoid a circular import:
#   client.py -> credits.py -> pricing.py -> ai/__init__.py -> engine.py -> client.py

logger = logging.getLogger("app.ai.client")

T = TypeVar("T", bound=BaseModel)

# Anthropic model default
ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-4-5-20250929"


# =============================================================================
# RETRY HELPERS
# =============================================================================

_RETRYABLE_STATUS_CODES = {408, 409, 429}
_PROVIDER_SEMAPHORES: dict[str, asyncio.Semaphore] = {}
_RAW_SCHEMA_CACHE: dict[type[BaseModel], dict] = {}
_CLEAN_SCHEMA_CACHE: dict[type[BaseModel], dict] = {}


def _retry_delay_seconds(attempt: int, err: Exception) -> float:
    """Compute backoff delay for retryable errors with jitter and Retry-After support."""
    retry_after = _extract_retry_after(err)
    if retry_after is not None:
        return max(0.0, retry_after)

    base = max(0.05, float(settings.LLM_RETRY_BASE_DELAY_SECONDS))
    max_delay = max(base, float(settings.LLM_RETRY_MAX_DELAY_SECONDS))
    exp = min(max_delay, base * (2 ** attempt))
    # Full jitter to avoid synchronized thundering-herd retries.
    return random.uniform(0.0, exp)


def _status_code_from_error(err: Exception) -> int | None:
    """Best-effort status code extraction across SDK/provider error types."""
    status = getattr(err, "status_code", None)
    if isinstance(status, int):
        return status

    response = getattr(err, "response", None)
    if response is not None:
        response_status = getattr(response, "status_code", None)
        if isinstance(response_status, int):
            return response_status

    return None


def _extract_retry_after(err: Exception) -> float | None:
    """Return Retry-After in seconds when available."""
    response = getattr(err, "response", None)
    headers = getattr(response, "headers", None)
    if not headers:
        return None

    retry_after = headers.get("retry-after") or headers.get("Retry-After")
    if not retry_after:
        return None

    # Retry-After can be seconds or HTTP date.
    try:
        return float(retry_after)
    except (TypeError, ValueError):
        pass

    try:
        from email.utils import parsedate_to_datetime
        dt = parsedate_to_datetime(retry_after)
        now = time.time()
        return max(0.0, dt.timestamp() - now)
    except Exception:
        return None


def _is_retryable_error(err: Exception) -> bool:
    """Return True for transient errors where retrying is likely to help."""
    if isinstance(err, (asyncio.TimeoutError, TimeoutError, ConnectionError)):
        return True

    # Malformed JSON from LLM output is worth retrying — model may return valid JSON next time
    if isinstance(err, (json.JSONDecodeError, ValueError)):
        return True

    status = _status_code_from_error(err)
    if status is not None:
        return status in _RETRYABLE_STATUS_CODES or status >= 500

    # OpenAI/Anthropic transient exceptions may not always expose status_code.
    name = type(err).__name__.lower()
    return "timeout" in name or "connection" in name or "temporarily" in str(err).lower()


_JSON_BLOCK_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```")


def _safe_parse_json(raw: str) -> dict | None:
    """
    Best-effort JSON parser for LLM output.

    1. Try direct parse.
    2. Strip markdown fences (```json ... ```).
    3. Repair common LLM mistakes: trailing commas, unescaped newlines in strings.
    4. Return None if all attempts fail (caller decides whether to retry).
    """
    # 1. Direct parse
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass

    # 2. Extract from markdown code fence
    m = _JSON_BLOCK_RE.search(raw)
    if m:
        try:
            return json.loads(m.group(1).strip())
        except json.JSONDecodeError:
            pass

    # 3. Repair common issues
    cleaned = raw.strip()
    # Remove trailing commas before } or ]
    cleaned = re.sub(r",\s*([}\]])", r"\1", cleaned)
    # Attempt parse after cleanup
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    return None


# =============================================================================
# TOKEN TRACKING
# =============================================================================

@dataclass
class LLMResult:
    """Wraps an LLM response with usage metadata."""
    content: str
    input_tokens: int = 0
    output_tokens: int = 0
    model: str = ""


@dataclass
class ChatStreamResult:
    """Final result yielded at the end of a chat stream with tools."""
    text: str
    tool_calls: list[dict]  # [{"id": str, "name": str, "input": dict}]
    input_tokens: int = 0
    output_tokens: int = 0


class UsageTracker:
    """Accumulates token usage across multiple LLM calls within a scope."""

    def __init__(self):
        self.records: list[LLMResult] = []
        self._start_time: float = time.monotonic()
        self._end_time: float | None = None

    def record(self, result: LLMResult):
        self.records.append(result)

    def finalize(self):
        """Mark the end of the tracked scope."""
        self._end_time = time.monotonic()

    @property
    def latency_ms(self) -> int:
        """Elapsed wall-clock time in milliseconds. Uses live reading if not finalized."""
        end = self._end_time or time.monotonic()
        return int((end - self._start_time) * 1000)

    @property
    def total_input(self) -> int:
        return sum(r.input_tokens for r in self.records)

    @property
    def total_output(self) -> int:
        return sum(r.output_tokens for r in self.records)

    @property
    def total_tokens(self) -> int:
        return self.total_input + self.total_output

    @property
    def call_count(self) -> int:
        return len(self.records)


# Async-task-local usage accumulator
_current_tracker: contextvars.ContextVar[UsageTracker | None] = contextvars.ContextVar(
    '_current_tracker', default=None
)


@contextmanager
def track_usage() -> Generator[UsageTracker, None, None]:
    """Context manager to track token usage and latency across LLM calls.

    Usage:
        with track_usage() as tracker:
            result = await llm.generate(...)
            # tracker.total_input, tracker.total_output, tracker.latency_ms now populated
    """
    tracker = UsageTracker()
    token = _current_tracker.set(tracker)
    try:
        yield tracker
    finally:
        tracker.finalize()
        _current_tracker.reset(token)


def _record_usage(content: str, input_tokens: int, output_tokens: int, model: str):
    """Record usage in the current tracker if one is active."""
    tracker = _current_tracker.get()
    if tracker is not None:
        tracker.record(LLMResult(
            content=content,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            model=model,
        ))


class LLMClient:
    """
    Async LLM client with structured output via tool_use / function calling.

    Methods:
        generate()            → Raw text response
        generate_structured() → Parsed Pydantic model via tool_use / function calling
        generate_stream()     → Async text stream
        generate_chat()       → Multi-turn conversation (text response)
    """

    def __init__(self, model: str | None = None, max_retries: int = 1, timeout: float = 60.0):
        self.provider = settings.LLM_PROVIDER.lower()
        self.max_retries = max(0, max_retries)
        provider_limit = max(1, int(settings.LLM_MAX_CONCURRENT_REQUESTS))
        self._request_semaphore = _PROVIDER_SEMAPHORES.setdefault(
            self.provider, asyncio.Semaphore(provider_limit)
        )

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
            # Disable SDK-level retries — we handle retries in our own
            # application-level loops. Leaving SDK retries on (default=2)
            # causes a cascading timeout: 3 SDK attempts × 60s timeout = 180s
            # before our app-level retry even kicks in, which then repeats.
            self.openai_client = openai.AsyncOpenAI(**client_kwargs, max_retries=0)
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

    async def _call_with_capacity(self, coro):
        """Run a provider request under a shared process-level semaphore."""
        async with self._request_semaphore:
            return await coro

    def _schema_for_model(self, output_model: Type[T]) -> dict:
        """Return cached JSON schema for an output model."""
        schema = _RAW_SCHEMA_CACHE.get(output_model)
        if schema is None:
            schema = output_model.model_json_schema()
            _RAW_SCHEMA_CACHE[output_model] = schema
        return schema

    def _clean_schema_for_model(self, output_model: Type[T]) -> dict:
        """Return cached cleaned schema for Anthropic tool_use compatibility."""
        schema = _CLEAN_SCHEMA_CACHE.get(output_model)
        if schema is None:
            schema = self._clean_schema(self._schema_for_model(output_model))
            _CLEAN_SCHEMA_CACHE[output_model] = schema
        return schema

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
        response = await self._call_with_capacity(
            self.anthropic_client.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                system=system,
                messages=[{"role": "user", "content": user}],
            )
        )
        text = response.content[0].text
        _record_usage(
            content=text,
            input_tokens=getattr(response.usage, 'input_tokens', 0),
            output_tokens=getattr(response.usage, 'output_tokens', 0),
            model=self.model,
        )
        return text

    async def _generate_openai(self, system, user, max_tokens, temperature) -> str:
        response = await self._call_with_capacity(
            self.openai_client.chat.completions.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            )
        )
        text = response.choices[0].message.content
        usage = response.usage
        _record_usage(
            content=text or "",
            input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
            output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
            model=self.model,
        )
        return text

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
        on_retry: Callable[[int, int, Exception], None] | None = None,
    ) -> T:
        """
        Generate structured output parsed into a Pydantic model.

        Anthropic: tool_use with tool_choice="any"
        OpenAI: function calling with tool_choice

        on_retry: optional callback(attempt, max_attempts, error) called before retry sleep.
        """
        if self.provider == "openai":
            return await self._structured_openai(system, user, output_model, max_tokens, temperature, on_retry)
        return await self._structured_anthropic(system, user, output_model, max_tokens, temperature, on_retry)

    async def _structured_anthropic(self, system, user, output_model, max_tokens, temperature, on_retry=None):
        cleaned_schema = self._clean_schema_for_model(output_model)

        tool = {
            "name": "output",
            "description": f"Output the structured result as {output_model.__name__}",
            "input_schema": cleaned_schema,
        }

        for attempt in range(self.max_retries + 1):
            try:
                response = await self._call_with_capacity(
                    self.anthropic_client.messages.create(
                        model=self.model,
                        max_tokens=max_tokens,
                        temperature=temperature,
                        system=system,
                        messages=[{"role": "user", "content": user}],
                        tools=[tool],
                        tool_choice={"type": "tool", "name": "output"},
                    )
                )

                _record_usage(
                    content="[structured]",
                    input_tokens=getattr(response.usage, 'input_tokens', 0),
                    output_tokens=getattr(response.usage, 'output_tokens', 0),
                    model=self.model,
                )

                for block in response.content:
                    if block.type == "tool_use" and block.name == "output":
                        return output_model.model_validate(block.input)

                raise ValueError("No tool_use block in response")

            except Exception as e:
                retryable = _is_retryable_error(e)
                logger.warning(
                    f"Structured generation attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed ({'retryable' if retryable else 'non-retryable'}): {type(e).__name__}: {e}"
                )
                if attempt == self.max_retries or not retryable:
                    raise
                if on_retry:
                    on_retry(attempt + 1, self.max_retries + 1, e)
                await asyncio.sleep(_retry_delay_seconds(attempt, e))
                temperature = min(1.0, temperature + 0.1)

    async def _structured_openai(self, system, user, output_model, max_tokens, temperature, on_retry=None):
        import time as _time
        schema = self._schema_for_model(output_model)

        tool = {
            "type": "function",
            "function": {
                "name": "output",
                "description": f"Output the structured result as {output_model.__name__}",
                "parameters": schema,
            },
        }

        for attempt in range(self.max_retries + 1):
            _call_t0 = _time.monotonic()
            try:
                response = await self._call_with_capacity(
                    self.openai_client.chat.completions.create(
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
                )

                usage = response.usage
                _record_usage(
                    content="[structured]",
                    input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
                    output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
                    model=self.model,
                )

                _call_dur = _time.monotonic() - _call_t0
                logger.info(
                    f"[LLM] OpenAI structured call ({output_model.__name__}) "
                    f"attempt {attempt + 1}: {_call_dur:.1f}s "
                    f"(in={getattr(response.usage, 'prompt_tokens', '?')}, "
                    f"out={getattr(response.usage, 'completion_tokens', '?')})"
                )

                msg = response.choices[0].message
                if msg.tool_calls:
                    args = msg.tool_calls[0].function.arguments
                    parsed = _safe_parse_json(args) if isinstance(args, str) else args
                    if parsed is not None:
                        return output_model.model_validate(parsed)

                # Fallback: try parsing the message content as JSON directly
                if msg.content:
                    parsed = _safe_parse_json(msg.content)
                    if parsed is not None:
                        try:
                            return output_model.model_validate(parsed)
                        except Exception:
                            pass

                raise ValueError("No tool call or parseable JSON in response")

            except Exception as e:
                retryable = _is_retryable_error(e)
                _call_dur = _time.monotonic() - _call_t0
                logger.warning(
                    f"Structured generation attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed after {_call_dur:.1f}s ({'retryable' if retryable else 'non-retryable'}): "
                    f"{type(e).__name__}: {e}"
                )
                if attempt == self.max_retries or not retryable:
                    raise
                if on_retry:
                    on_retry(attempt + 1, self.max_retries + 1, e)
                await asyncio.sleep(_retry_delay_seconds(attempt, e))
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
        async with self._request_semaphore:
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
        async with self._request_semaphore:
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
    # generate_chat_structured() → Multi-turn chat with structured output
    # -------------------------------------------------------------------------

    async def generate_chat_structured(
        self,
        system: str,
        messages: list[dict],
        output_model: Type[T],
        max_tokens: int = 2048,
        temperature: float = 0.7,
    ) -> T:
        """
        Multi-turn chat that returns a parsed Pydantic model via tool_use.

        Combines generate_chat() message handling with generate_structured() tool_use.
        Used for ChatAgent to return both conversational text AND optional actions.
        """
        if self.provider == "openai":
            return await self._chat_structured_openai(system, messages, output_model, max_tokens, temperature)
        return await self._chat_structured_anthropic(system, messages, output_model, max_tokens, temperature)

    async def _chat_structured_anthropic(self, system, messages, output_model, max_tokens, temperature):
        cleaned_schema = self._clean_schema_for_model(output_model)

        tool = {
            "name": "output",
            "description": f"Output the structured result as {output_model.__name__}",
            "input_schema": cleaned_schema,
        }

        for attempt in range(self.max_retries + 1):
            try:
                response = await self._call_with_capacity(
                    self.anthropic_client.messages.create(
                        model=self.model,
                        max_tokens=max_tokens,
                        temperature=temperature,
                        system=system,
                        messages=messages,
                        tools=[tool],
                        tool_choice={"type": "tool", "name": "output"},
                    )
                )

                _record_usage(
                    content="[chat_structured]",
                    input_tokens=getattr(response.usage, 'input_tokens', 0),
                    output_tokens=getattr(response.usage, 'output_tokens', 0),
                    model=self.model,
                )

                for block in response.content:
                    if block.type == "tool_use" and block.name == "output":
                        return output_model.model_validate(block.input)

                raise ValueError("No tool_use block in response")

            except Exception as e:
                retryable = _is_retryable_error(e)
                logger.warning(
                    f"Chat structured attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed ({'retryable' if retryable else 'non-retryable'}): {type(e).__name__}: {e}"
                )
                if attempt == self.max_retries or not retryable:
                    raise
                await asyncio.sleep(_retry_delay_seconds(attempt, e))
                temperature = min(1.0, temperature + 0.1)

    async def _chat_structured_openai(self, system, messages, output_model, max_tokens, temperature):
        schema = self._schema_for_model(output_model)

        tool = {
            "type": "function",
            "function": {
                "name": "output",
                "description": f"Output the structured result as {output_model.__name__}",
                "parameters": schema,
            },
        }

        openai_messages = [{"role": "system", "content": system}] + messages

        for attempt in range(self.max_retries + 1):
            try:
                response = await self._call_with_capacity(
                    self.openai_client.chat.completions.create(
                        model=self.model,
                        max_tokens=max_tokens,
                        temperature=temperature,
                        messages=openai_messages,
                        tools=[tool],
                        tool_choice={"type": "function", "function": {"name": "output"}},
                    )
                )

                usage = response.usage
                _record_usage(
                    content="[chat_structured]",
                    input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
                    output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
                    model=self.model,
                )

                msg = response.choices[0].message
                if msg.tool_calls:
                    args = msg.tool_calls[0].function.arguments
                    parsed = json.loads(args) if isinstance(args, str) else args
                    return output_model.model_validate(parsed)

                if msg.content:
                    try:
                        parsed = json.loads(msg.content)
                        return output_model.model_validate(parsed)
                    except (json.JSONDecodeError, Exception):
                        pass

                raise ValueError("No tool call or parseable JSON in response")

            except Exception as e:
                retryable = _is_retryable_error(e)
                logger.warning(
                    f"Chat structured attempt {attempt + 1}/{self.max_retries + 1} "
                    f"failed ({'retryable' if retryable else 'non-retryable'}): {type(e).__name__}: {e}"
                )
                if attempt == self.max_retries or not retryable:
                    raise
                await asyncio.sleep(_retry_delay_seconds(attempt, e))
                temperature = min(1.0, temperature + 0.1)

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
        response = await self._call_with_capacity(
            self.anthropic_client.messages.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                system=system,
                messages=messages,
            )
        )
        text = response.content[0].text
        _record_usage(
            content=text,
            input_tokens=getattr(response.usage, 'input_tokens', 0),
            output_tokens=getattr(response.usage, 'output_tokens', 0),
            model=self.model,
        )
        return text

    async def _chat_openai(self, system, messages, max_tokens, temperature) -> str:
        openai_messages = [{"role": "system", "content": system}] + messages
        response = await self._call_with_capacity(
            self.openai_client.chat.completions.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=openai_messages,
            )
        )
        text = response.choices[0].message.content
        usage = response.usage
        _record_usage(
            content=text or "",
            input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
            output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
            model=self.model,
        )
        return text

    # -------------------------------------------------------------------------
    # generate_chat_stream() → Multi-turn streaming (text only)
    # -------------------------------------------------------------------------

    async def generate_chat_stream(
        self,
        system: str,
        messages: list[dict],
        max_tokens: int = 2048,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        """Stream text chunks from a multi-turn chat (no tools)."""
        if self.provider == "openai":
            async for chunk in self._chat_stream_openai(system, messages, max_tokens, temperature):
                yield chunk
        else:
            async for chunk in self._chat_stream_anthropic(system, messages, max_tokens, temperature):
                yield chunk

    async def _chat_stream_anthropic(self, system, messages, max_tokens, temperature):
        async with self._request_semaphore:
            async with self.anthropic_client.messages.stream(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                system=system,
                messages=messages,
            ) as stream:
                async for text in stream.text_stream:
                    yield text
                final = await stream.get_final_message()
                _record_usage(
                    content="[chat_stream]",
                    input_tokens=getattr(final.usage, 'input_tokens', 0),
                    output_tokens=getattr(final.usage, 'output_tokens', 0),
                    model=self.model,
                )

    async def _chat_stream_openai(self, system, messages, max_tokens, temperature):
        openai_messages = [{"role": "system", "content": system}] + messages
        async with self._request_semaphore:
            stream = await self.openai_client.chat.completions.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=openai_messages,
                stream=True,
                stream_options={"include_usage": True},
            )
            input_tokens = 0
            output_tokens = 0
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
                if chunk.usage:
                    input_tokens = chunk.usage.prompt_tokens or 0
                    output_tokens = chunk.usage.completion_tokens or 0
            _record_usage(
                content="[chat_stream]",
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                model=self.model,
            )

    # -------------------------------------------------------------------------
    # generate_chat_stream_with_tools() → Multi-turn streaming + tool capture
    # -------------------------------------------------------------------------

    async def generate_chat_stream_with_tools(
        self,
        system: str,
        messages: list[dict],
        tools: list[dict],
        max_tokens: int = 2048,
        temperature: float = 0.7,
    ) -> AsyncIterator[str | ChatStreamResult]:
        """Stream text from multi-turn chat, capturing tool calls at end.

        Yields ``str`` chunks for text deltas, then a final ``ChatStreamResult``
        containing the accumulated text and any tool calls.
        """
        if self.provider == "openai":
            async for item in self._chat_stream_tools_openai(
                system, messages, tools, max_tokens, temperature
            ):
                yield item
        else:
            async for item in self._chat_stream_tools_anthropic(
                system, messages, tools, max_tokens, temperature
            ):
                yield item

    async def _chat_stream_tools_anthropic(self, system, messages, tools, max_tokens, temperature):
        async with self._request_semaphore:
            async with self.anthropic_client.messages.stream(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                system=system,
                messages=messages,
                tools=tools,
                tool_choice={"type": "auto"},
            ) as stream:
                tool_inputs: dict[int, dict] = {}  # block index → {id, name, json_str}
                full_text = ""

                async for event in stream:
                    if event.type == "content_block_start":
                        cb = event.content_block
                        if hasattr(cb, "type") and cb.type == "tool_use":
                            tool_inputs[event.index] = {
                                "id": cb.id,
                                "name": cb.name,
                                "json_str": "",
                            }
                    elif event.type == "content_block_delta":
                        if event.delta.type == "text_delta":
                            full_text += event.delta.text
                            yield event.delta.text
                        elif event.delta.type == "input_json_delta":
                            if event.index in tool_inputs:
                                tool_inputs[event.index]["json_str"] += event.delta.partial_json

                final = await stream.get_final_message()
                _record_usage(
                    content="[chat_stream_tools]",
                    input_tokens=getattr(final.usage, 'input_tokens', 0),
                    output_tokens=getattr(final.usage, 'output_tokens', 0),
                    model=self.model,
                )

                tool_calls = []
                for info in tool_inputs.values():
                    tool_calls.append({
                        "id": info["id"],
                        "name": info["name"],
                        "input": json.loads(info["json_str"]) if info["json_str"] else {},
                    })

                yield ChatStreamResult(
                    text=full_text,
                    tool_calls=tool_calls,
                    input_tokens=getattr(final.usage, 'input_tokens', 0),
                    output_tokens=getattr(final.usage, 'output_tokens', 0),
                )

    async def _chat_stream_tools_openai(self, system, messages, tools, max_tokens, temperature):
        openai_messages = [{"role": "system", "content": system}] + messages

        # Convert tools to OpenAI format if needed
        openai_tools = []
        for t in tools:
            if "type" in t and t["type"] == "function":
                openai_tools.append(t)
            else:
                openai_tools.append({
                    "type": "function",
                    "function": {
                        "name": t["name"],
                        "description": t.get("description", ""),
                        "parameters": t.get("input_schema", {"type": "object", "properties": {}}),
                    },
                })

        async with self._request_semaphore:
            stream = await self.openai_client.chat.completions.create(
                model=self.model,
                max_tokens=max_tokens,
                temperature=temperature,
                messages=openai_messages,
                tools=openai_tools,
                tool_choice="auto",
                stream=True,
                stream_options={"include_usage": True},
            )

            full_text = ""
            tool_call_buffers: dict[int, dict] = {}
            input_tokens = 0
            output_tokens = 0

            async for chunk in stream:
                if chunk.choices:
                    delta = chunk.choices[0].delta
                    if delta.content:
                        full_text += delta.content
                        yield delta.content
                    if delta.tool_calls:
                        for tc in delta.tool_calls:
                            idx = tc.index
                            if idx not in tool_call_buffers:
                                tool_call_buffers[idx] = {
                                    "id": tc.id or "",
                                    "name": "",
                                    "arguments": "",
                                }
                            if tc.id:
                                tool_call_buffers[idx]["id"] = tc.id
                            if tc.function and tc.function.name:
                                tool_call_buffers[idx]["name"] = tc.function.name
                            if tc.function and tc.function.arguments:
                                tool_call_buffers[idx]["arguments"] += tc.function.arguments
                if chunk.usage:
                    input_tokens = chunk.usage.prompt_tokens or 0
                    output_tokens = chunk.usage.completion_tokens or 0

            _record_usage(
                content="[chat_stream_tools]",
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                model=self.model,
            )

            tool_calls = []
            for info in tool_call_buffers.values():
                tool_calls.append({
                    "id": info["id"],
                    "name": info["name"],
                    "input": json.loads(info["arguments"]) if info["arguments"] else {},
                })

            yield ChatStreamResult(
                text=full_text,
                tool_calls=tool_calls,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
            )

    # -------------------------------------------------------------------------
    # Tool schema helper
    # -------------------------------------------------------------------------

    def tool_schema_for(self, output_model: type) -> dict:
        """Return a cleaned JSON schema suitable for tool use definitions."""
        if self.provider == "openai":
            return self._schema_for_model(output_model)
        return self._clean_schema_for_model(output_model)

    # -------------------------------------------------------------------------
    # generate_with_tools() → Agentic tool loop (text response)
    # -------------------------------------------------------------------------

    async def generate_with_tools(
        self,
        system: str,
        messages: list[dict],
        tools: list[dict],
        tool_executor,
        max_iterations: int | None = None,
        max_tokens: int = 4096,
        temperature: float = 0.7,
    ) -> str:
        """
        Multi-turn agentic loop: send to LLM → if tool_use → execute → append result → repeat.

        Args:
            tools: Anthropic-format tool defs [{"name", "description", "input_schema"}]
                   or OpenAI-format [{"type": "function", "function": {...}}]
            tool_executor: async callable(name, args) → dict with "content" key
            max_iterations: hard cap on loop iterations

        Returns the final text response.
        """
        if max_iterations is None:
            max_iterations = max(1, int(settings.LLM_TOOL_MAX_ITERATIONS))
        if self.provider == "openai":
            return await self._tools_loop_openai(
                system, messages, tools, tool_executor, max_iterations, max_tokens, temperature
            )
        return await self._tools_loop_anthropic(
            system, messages, tools, tool_executor, max_iterations, max_tokens, temperature
        )

    async def _tools_loop_anthropic(
        self, system, messages, tools, tool_executor, max_iterations, max_tokens, temperature
    ) -> str:
        msgs = list(messages)
        last_text = ""
        loop_start = time.monotonic()
        max_seconds = max(1.0, float(settings.LLM_TOOL_MAX_SECONDS))

        for iteration in range(max_iterations):
            if (time.monotonic() - loop_start) >= max_seconds:
                logger.warning(f"[LLM] Tool loop timed out after {max_seconds:.1f}s")
                break

            response = await self._call_with_capacity(
                self.anthropic_client.messages.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    system=system,
                    messages=msgs,
                    tools=tools,
                    tool_choice={"type": "auto"},
                )
            )

            _record_usage(
                content="[tools_loop]",
                input_tokens=getattr(response.usage, 'input_tokens', 0),
                output_tokens=getattr(response.usage, 'output_tokens', 0),
                model=self.model,
            )

            # Check if response has tool_use blocks
            tool_use_blocks = [b for b in response.content if b.type == "tool_use"]
            text_blocks = [b for b in response.content if b.type == "text"]

            if text_blocks:
                last_text = text_blocks[-1].text

            if not tool_use_blocks:
                # No tool calls — we're done
                return last_text

            # Append assistant message with full content
            msgs.append({"role": "assistant", "content": response.content})

            # Execute each tool and build tool_result blocks
            tool_results = []
            for block in tool_use_blocks:
                result = await tool_executor(block.name, block.input)
                content = result.get("content", "") if isinstance(result, dict) else str(result)
                is_error = result.get("is_error", False) if isinstance(result, dict) else False
                tool_results.append({
                    "type": "tool_result",
                    "tool_use_id": block.id,
                    "content": content,
                    "is_error": is_error,
                })

            msgs.append({"role": "user", "content": tool_results})

        logger.warning(f"[LLM] Tool loop ended before final response (iterations={max_iterations})")
        return last_text or "I was unable to complete the request within the allowed number of steps."

    async def _tools_loop_openai(
        self, system, messages, tools, tool_executor, max_iterations, max_tokens, temperature
    ) -> str:
        msgs = [{"role": "system", "content": system}] + list(messages)
        last_text = ""
        loop_start = time.monotonic()
        max_seconds = max(1.0, float(settings.LLM_TOOL_MAX_SECONDS))

        # Convert tools to OpenAI format if they're in Anthropic format
        openai_tools = []
        for t in tools:
            if "type" in t and t["type"] == "function":
                openai_tools.append(t)
            else:
                openai_tools.append({
                    "type": "function",
                    "function": {
                        "name": t["name"],
                        "description": t.get("description", ""),
                        "parameters": t.get("input_schema", {"type": "object", "properties": {}}),
                    },
                })

        for iteration in range(max_iterations):
            if (time.monotonic() - loop_start) >= max_seconds:
                logger.warning(f"[LLM] Tool loop timed out after {max_seconds:.1f}s")
                break

            response = await self._call_with_capacity(
                self.openai_client.chat.completions.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    messages=msgs,
                    tools=openai_tools,
                    tool_choice="auto",
                )
            )

            usage = response.usage
            _record_usage(
                content="[tools_loop]",
                input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
                output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
                model=self.model,
            )

            msg = response.choices[0].message

            if msg.content:
                last_text = msg.content

            if not msg.tool_calls:
                return last_text

            # Append assistant message
            msgs.append(msg)

            # Execute each tool call
            for tc in msg.tool_calls:
                args = json.loads(tc.function.arguments) if isinstance(tc.function.arguments, str) else tc.function.arguments
                result = await tool_executor(tc.function.name, args)
                content = result.get("content", "") if isinstance(result, dict) else str(result)
                msgs.append({
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "content": content,
                })

        logger.warning(f"[LLM] Tool loop ended before final response (iterations={max_iterations})")
        return last_text or "I was unable to complete the request within the allowed number of steps."

    # -------------------------------------------------------------------------
    # generate_structured_with_tools() → Agentic loop with structured output
    # -------------------------------------------------------------------------

    async def generate_structured_with_tools(
        self,
        system: str,
        messages: list[dict],
        output_model: Type[T],
        tools: list[dict],
        tool_executor,
        max_iterations: int | None = None,
        max_tokens: int = 4096,
        temperature: float = 0.7,
    ) -> T:
        """
        Agentic loop that can call MCP tools AND produce structured output.

        The Pydantic output model is exposed as an "output" tool alongside MCP tools.
        When the LLM calls the "output" tool, it's parsed and returned.
        When the LLM calls an MCP tool, it's executed and the loop continues.
        """
        if max_iterations is None:
            max_iterations = max(1, int(settings.LLM_TOOL_MAX_ITERATIONS))
        if self.provider == "openai":
            return await self._structured_tools_loop_openai(
                system, messages, output_model, tools, tool_executor,
                max_iterations, max_tokens, temperature
            )
        return await self._structured_tools_loop_anthropic(
            system, messages, output_model, tools, tool_executor,
            max_iterations, max_tokens, temperature
        )

    async def _structured_tools_loop_anthropic(
        self, system, messages, output_model, mcp_tools, tool_executor,
        max_iterations, max_tokens, temperature
    ) -> T:
        cleaned_schema = self._clean_schema_for_model(output_model)

        output_tool = {
            "name": "output",
            "description": f"Output the structured result as {output_model.__name__}. Call this when you have gathered enough information.",
            "input_schema": cleaned_schema,
        }
        all_tools = list(mcp_tools) + [output_tool]
        msgs = list(messages)
        loop_start = time.monotonic()
        max_seconds = max(1.0, float(settings.LLM_TOOL_MAX_SECONDS))

        for iteration in range(max_iterations):
            if (time.monotonic() - loop_start) >= max_seconds:
                raise ValueError(f"Structured tool loop timed out after {max_seconds:.1f}s")

            response = await self._call_with_capacity(
                self.anthropic_client.messages.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    system=system,
                    messages=msgs,
                    tools=all_tools,
                    tool_choice={"type": "auto"},
                )
            )

            _record_usage(
                content="[structured_tools_loop]",
                input_tokens=getattr(response.usage, 'input_tokens', 0),
                output_tokens=getattr(response.usage, 'output_tokens', 0),
                model=self.model,
            )

            tool_use_blocks = [b for b in response.content if b.type == "tool_use"]

            if not tool_use_blocks:
                # No tool calls — extract text from response and force a structured call
                text_parts = [b.text for b in response.content if hasattr(b, "text")]
                fallback_prompt = "\n".join(text_parts) if text_parts else "Please provide the structured output now."
                return await self._structured_anthropic(
                    system, fallback_prompt, output_model, max_tokens, temperature
                )

            # Check if the output tool was called
            for block in tool_use_blocks:
                if block.name == "output":
                    return output_model.model_validate(block.input)

            # Execute MCP tools
            msgs.append({"role": "assistant", "content": response.content})
            tool_results = []
            for block in tool_use_blocks:
                result = await tool_executor(block.name, block.input)
                content = result.get("content", "") if isinstance(result, dict) else str(result)
                is_error = result.get("is_error", False) if isinstance(result, dict) else False
                tool_results.append({
                    "type": "tool_result",
                    "tool_use_id": block.id,
                    "content": content,
                    "is_error": is_error,
                })
            msgs.append({"role": "user", "content": tool_results})

        # Fallback: force structured output on final iteration
        raise ValueError(f"Structured tool loop exhausted after {max_iterations} iterations")

    async def _structured_tools_loop_openai(
        self, system, messages, output_model, mcp_tools, tool_executor,
        max_iterations, max_tokens, temperature
    ) -> T:
        schema = self._schema_for_model(output_model)
        output_tool = {
            "type": "function",
            "function": {
                "name": "output",
                "description": f"Output the structured result as {output_model.__name__}. Call this when you have gathered enough information.",
                "parameters": schema,
            },
        }

        openai_tools = []
        for t in mcp_tools:
            if "type" in t and t["type"] == "function":
                openai_tools.append(t)
            else:
                openai_tools.append({
                    "type": "function",
                    "function": {
                        "name": t["name"],
                        "description": t.get("description", ""),
                        "parameters": t.get("input_schema", {"type": "object", "properties": {}}),
                    },
                })
        openai_tools.append(output_tool)

        msgs = [{"role": "system", "content": system}] + list(messages)
        loop_start = time.monotonic()
        max_seconds = max(1.0, float(settings.LLM_TOOL_MAX_SECONDS))

        for iteration in range(max_iterations):
            if (time.monotonic() - loop_start) >= max_seconds:
                raise ValueError(f"Structured tool loop timed out after {max_seconds:.1f}s")

            response = await self._call_with_capacity(
                self.openai_client.chat.completions.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    messages=msgs,
                    tools=openai_tools,
                    tool_choice="auto",
                )
            )

            usage = response.usage
            _record_usage(
                content="[structured_tools_loop]",
                input_tokens=getattr(usage, 'prompt_tokens', 0) if usage else 0,
                output_tokens=getattr(usage, 'completion_tokens', 0) if usage else 0,
                model=self.model,
            )

            msg = response.choices[0].message

            if not msg.tool_calls:
                # Try parsing content as JSON
                if msg.content:
                    try:
                        parsed = json.loads(msg.content)
                        return output_model.model_validate(parsed)
                    except (json.JSONDecodeError, Exception):
                        pass
                raise ValueError("No tool calls in structured tools loop response")

            # Check if output tool was called
            for tc in msg.tool_calls:
                if tc.function.name == "output":
                    args = json.loads(tc.function.arguments) if isinstance(tc.function.arguments, str) else tc.function.arguments
                    return output_model.model_validate(args)

            # Execute MCP tools
            msgs.append(msg)
            for tc in msg.tool_calls:
                args = json.loads(tc.function.arguments) if isinstance(tc.function.arguments, str) else tc.function.arguments
                result = await tool_executor(tc.function.name, args)
                content = result.get("content", "") if isinstance(result, dict) else str(result)
                msgs.append({
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "content": content,
                })

        raise ValueError(f"Structured tool loop exhausted after {max_iterations} iterations")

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


# =============================================================================
# UNIFIED USAGE RECORDING
# =============================================================================

async def record_llm_usage(
    db,
    *,
    tracker: UsageTracker | None = None,
    input_tokens: int = 0,
    output_tokens: int = 0,
    latency_ms: int = 0,
    model: str,
    provider: str,
    request_type: str,
    user_id,
    plot_id=None,
    task_id=None,
    thread_id=None,
    message_id=None,
    extra_data: dict | None = None,
):
    """Record an LLMUsage row and atomically increment UserTokenAccount counters.

    Resolves tokens and latency from ``tracker`` when provided, otherwise uses raw values.
    Returns None (no-op) if zero tokens were used.
    Does NOT commit — the caller controls the transaction boundary.
    """
    from app.ai.pricing import compute_cost_cents, compute_cost_from_records
    from app.models.llm import LLMUsage
    from app.models.user.token_account import UserTokenAccount
    from sqlalchemy import select, update as sa_update

    # Resolve token counts and latency from tracker
    if tracker is not None:
        input_tokens = tracker.total_input
        output_tokens = tracker.total_output
        if latency_ms == 0:
            latency_ms = tracker.latency_ms
    total = input_tokens + output_tokens
    if total == 0:
        return None

    # Compute cost — use per-record pricing when tracker has mixed models
    if tracker is not None and tracker.records:
        cost = compute_cost_from_records(tracker.records)
    else:
        cost = compute_cost_cents(model, input_tokens, output_tokens)

    # Create LLMUsage record
    usage = LLMUsage(
        model=model,
        provider=provider,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        total_tokens=total,
        cost_cents=cost,
        latency_ms=latency_ms,
        request_type=request_type,
        user_id=user_id,
        plot_id=plot_id,
        task_id=task_id,
        thread_id=thread_id,
        message_id=message_id,
        extra_data=extra_data or {},
    )
    db.add(usage)

    # Atomically increment UserTokenAccount counters
    result = await db.execute(
        sa_update(UserTokenAccount)
        .where(UserTokenAccount.user_id == user_id)
        .values(
            total_input_tokens=UserTokenAccount.total_input_tokens + input_tokens,
            total_output_tokens=UserTokenAccount.total_output_tokens + output_tokens,
            total_tokens=UserTokenAccount.total_tokens + total,
            total_cost_cents=UserTokenAccount.total_cost_cents + cost,
            total_requests=UserTokenAccount.total_requests + 1,
        )
    )

    # Lazy-create if row doesn't exist (defensive for pre-migration users)
    if result.rowcount == 0:
        account = UserTokenAccount(
            user_id=user_id,
            total_input_tokens=input_tokens,
            total_output_tokens=output_tokens,
            total_tokens=total,
            total_cost_cents=cost,
            total_requests=1,
        )
        db.add(account)

    # ── Credit debit (after token accounting) ──────────────
    from app.ai.pricing import cost_cents_to_credits  # deferred to avoid circular import
    from app.services.credits import debit_credits

    credits = cost_cents_to_credits(cost)
    if credits > 0:
        await debit_credits(
            db,
            user_id=user_id,
            amount=credits,
            description=f"{request_type} ({model})",
            llm_usage_id=usage.id,
            plot_id=plot_id,
            vendor=provider,
        )

    return usage


# Module-level singletons
llm = LLMClient()
if settings.LLM_FAST_MODEL:
    fast_llm = LLMClient(model=settings.LLM_FAST_MODEL)
else:
    logger.warning(
        "LLM_FAST_MODEL is not configured; fast-path agents will use the primary model '%s'.",
        llm.model,
    )
    fast_llm = llm
