"""Groq client wrapper. All failures become LLMError (never a fabricated answer)."""
from __future__ import annotations

import json
import re
import time
from typing import Protocol

import groq

from app.core.config import Settings


class LLMError(Exception):
    """kind: not_configured | rate_limited | timeout | unreachable | auth | model_unavailable | service_error | bad_output"""

    def __init__(self, kind: str, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.kind, self.message, self.retry_after = kind, message, retry_after


class LLM(Protocol):
    model: str

    def complete(self, messages: list[dict], *, json_mode: bool = True, max_tokens: int = 1500) -> str: ...
    def list_models(self) -> list[str]: ...


class NullLLM:
    model = "(not configured)"

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        raise LLMError("not_configured", "GROQ_API_KEY is not set in backend/.env.")

    def list_models(self):
        raise LLMError("not_configured", "GROQ_API_KEY is not set in backend/.env.")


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
    def __init__(self, api_key: str, model: str, timeout_s: float = 25.0, max_attempts: int = 3):
        self.model = model
        self.max_attempts = max(1, max_attempts)
        self._reasoning = "gpt-oss" in model.lower()  # reasoning models spend completion tokens on thinking
        self._client = groq.Groq(api_key=api_key, timeout=timeout_s, max_retries=0)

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


def build_llm(s: Settings) -> LLM:
    key = s.groq_api_key.get_secret_value().strip() if s.groq_api_key else ""
    if not key or key.startswith("your-"):
        return NullLLM()
    return GroqLLM(key, s.groq_model, s.groq_timeout_s, s.groq_max_attempts)
