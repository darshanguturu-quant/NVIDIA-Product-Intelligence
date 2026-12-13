"""Groq client wrapper. All failures become LLMError (never a fabricated answer)."""
from __future__ import annotations

import json
import re
import time
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Callable, Iterator, Protocol

import groq
import httpx

from app.core.config import Settings
from app.services.net import provider_transport


class LLMError(Exception):
    """kind: not_configured | rate_limited | timeout | unreachable | auth | model_unavailable | service_error | bad_output"""

    def __init__(self, kind: str, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.kind, self.message, self.retry_after = kind, message, retry_after


class LLM(Protocol):
    model: str

    def complete(self, messages: list[dict], *, json_mode: bool = True, max_tokens: int = 1500) -> str: ...
    def list_models(self) -> list[str]: ...


@dataclass
class Usage:
    """Model usage for one request. Token counts stay None unless the provider actually reports them."""
    calls: int = 0
    errors: int = 0
    llm_ms: float = 0.0
    prompt_tokens: int | None = None
    completion_tokens: int | None = None


_usage: ContextVar[Usage | None] = ContextVar("llm_usage", default=None)


@contextmanager
def track_usage() -> Iterator[Usage]:
    u = Usage()
    token = _usage.set(u)
    try:
        yield u
    finally:
        _usage.reset(token)


def record_tokens(prompt: int | None, completion: int | None) -> None:
    """Called by provider adapters with the counts from the API response (retries included)."""
    u = _usage.get()
    if u is None:
        return
    if prompt is not None:
        u.prompt_tokens = (u.prompt_tokens or 0) + prompt
    if completion is not None:
        u.completion_tokens = (u.completion_tokens or 0) + completion


class MeteredLLM:
    """Wraps any provider so calls, errors and latency are measured the same way for all of them."""

    def __init__(self, inner: LLM):
        self.inner = inner
        self.model = inner.model

    def complete(self, messages: list[dict], *, json_mode: bool = True, max_tokens: int = 1500) -> str:
        u, t0 = _usage.get(), time.perf_counter()
        try:
            return self.inner.complete(messages, json_mode=json_mode, max_tokens=max_tokens)
        except LLMError:
            if u:
                u.errors += 1
            raise
        finally:
            if u:
                u.calls += 1
                u.llm_ms += (time.perf_counter() - t0) * 1000

    def list_models(self) -> list[str]:
        return self.inner.list_models()


class ContextLLM:
    """Adds organization context to the system prompt without changing the built-in prompts."""

    def __init__(self, inner: LLM, context: str):
        self.inner, self.context, self.model = inner, context, inner.model

    def complete(self, messages: list[dict], *, json_mode: bool = True, max_tokens: int = 1500) -> str:
        first = {**messages[0], "content": f"{messages[0]['content']}\n\n{self.context}"}
        return self.inner.complete([first, *messages[1:]], json_mode=json_mode, max_tokens=max_tokens)

    def list_models(self) -> list[str]:
        return self.inner.list_models()


class NullLLM:
    provider = "none"
    model = "(not configured)"

    def __init__(self, reason: str = "GROQ_API_KEY is not set in backend/.env."):
        self.reason = reason

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        raise LLMError("not_configured", self.reason)

    def list_models(self):
        raise LLMError("not_configured", self.reason)


def extract_json(text: str) -> dict:
    """Parse a JSON object from model output (tolerates code fences / leading prose)."""
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", (text or "").strip())
    try:
        v = json.loads(t)
    except json.JSONDecodeError:
        a, b = t.find("{"), t.rfind("}")
        if a < 0 or b <= a:
            raise LLMError("bad_output", "Model did not return JSON.")
        try:
            v = json.loads(t[a:b + 1])
        except json.JSONDecodeError as e:
            raise LLMError("bad_output", f"Model returned invalid JSON: {e}") from e
    if not isinstance(v, dict):
        raise LLMError("bad_output", "Model JSON was not an object.")
    return v


class GroqLLM:
    provider = "groq"

    def __init__(self, api_key: str, model: str, timeout_s: float = 25.0, max_attempts: int = 3):
        self.model = model
        self.max_attempts = max(1, max_attempts)
        self._reasoning = "gpt-oss" in model.lower()  # reasoning models spend completion tokens on thinking
        transport = provider_transport()
        http = httpx.Client(transport=transport, timeout=timeout_s, follow_redirects=True) if transport else None
        self._client = groq.Groq(api_key=api_key, timeout=timeout_s, max_retries=0, http_client=http)

    def _map(self, e: Exception) -> LLMError:
        if isinstance(e, groq.RateLimitError):
            ra = None
            try:
                ra = float(e.response.headers.get("retry-after", ""))
            except Exception:
                pass
            return LLMError("rate_limited", "Groq rate limit reached (free tier).", ra)
        if isinstance(e, groq.APITimeoutError):
            return LLMError("timeout", "Groq did not respond in time.")
        if isinstance(e, groq.APIConnectionError):
            return LLMError("unreachable", "Could not reach the Groq API.")
        if isinstance(e, (groq.AuthenticationError, groq.PermissionDeniedError)):
            return LLMError("auth", "Groq rejected the API key (check GROQ_API_KEY).")
        if isinstance(e, groq.NotFoundError) or (isinstance(e, groq.BadRequestError)
                                                 and re.search(r"model", str(e), re.I)
                                                 and re.search(r"not found|decommission|does not exist|deprecat|access", str(e), re.I)):
            return LLMError("model_unavailable", f"Model '{self.model}' is not available on this Groq account. "
                            "Set GROQ_MODEL to an available model (see GET /api/assistant/status).")
        if isinstance(e, groq.APIStatusError):
            return LLMError("service_error", f"Groq returned an error (HTTP {e.status_code}).")
        return LLMError("service_error", "Unexpected error calling Groq.")

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        last: LLMError | None = None
        use_json = json_mode
        attempt = 0
        while attempt < self.max_attempts:   # parameter fallbacks below `continue` without consuming an attempt
            try:
                kw = dict(model=self.model, messages=messages, temperature=0, max_completion_tokens=max_tokens)
                if use_json:
                    kw["response_format"] = {"type": "json_object"}
                if self._reasoning:
                    kw["reasoning_effort"] = "low"
                    kw["max_completion_tokens"] = max_tokens + 1500  # headroom for hidden reasoning tokens
                r = self._client.chat.completions.create(**kw)
                usage = getattr(r, "usage", None)
                record_tokens(getattr(usage, "prompt_tokens", None), getattr(usage, "completion_tokens", None))
                content = r.choices[0].message.content if r.choices else None
                if not content:
                    raise LLMError("bad_output", "Groq returned an empty response.")
                return content
            except LLMError as e:
                last = e
            except groq.BadRequestError as e:
                if self._reasoning and re.search(r"reasoning_effort", str(e), re.I):
                    self._reasoning = False  # this model does not accept the parameter
                    continue
                if use_json and re.search(r"response_format|json", str(e), re.I):
                    use_json = False  # model without JSON mode: rely on prompt + validation
                    continue
                last = self._map(e)
            except Exception as e:
                last = self._map(e)
            if last.kind in ("auth", "model_unavailable", "not_configured"):
                break
            if attempt + 1 < self.max_attempts:
                wait = min(last.retry_after or (1.5 * (attempt + 1)), 25.0)
                if last.kind == "rate_limited" and (last.retry_after or 0) > 25:
                    break  # long wait: surface to the client instead of blocking the request
                time.sleep(wait)
            attempt += 1
        raise last or LLMError("service_error", "Groq call failed.")

    def list_models(self) -> list[str]:
        try:
            return sorted(m.id for m in self._client.models.list().data)
        except Exception as e:
            raise self._map(e) from e


def _build_groq(s: Settings) -> LLM:
    key = s.groq_api_key.get_secret_value().strip() if s.groq_api_key else ""
    if not key or key.startswith("your-"):
        return NullLLM()
    return GroqLLM(key, s.groq_model, s.groq_timeout_s, s.groq_max_attempts)


# Provider adapters register here; LLM_PROVIDER selects one.
def _build_nim(s: Settings) -> LLM:
    from app.services.nim import build_nim   # imported here: nim imports from this module
    return build_nim(s)


PROVIDERS: dict[str, Callable[[Settings], LLM]] = {"groq": _build_groq, "nim": _build_nim}


def build_llm(s: Settings) -> LLM:
    name = s.llm_provider.strip().lower()
    if name not in PROVIDERS:
        raise ValueError(f"Unknown LLM_PROVIDER '{s.llm_provider}'. Available: {', '.join(sorted(PROVIDERS))}.")
    return PROVIDERS[name](s)
