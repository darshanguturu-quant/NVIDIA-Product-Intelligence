"""NVIDIA NIM adapter (OpenAI-compatible HTTP API, hosted or self-hosted). Optional; select with LLM_PROVIDER=nim.

Tested against a mock transport only - it has not been verified against a live NIM endpoint.
"""
from __future__ import annotations

import httpx

from app.core.config import Settings
from app.services.llm import LLMError, NullLLM, record_tokens
from app.services.net import provider_transport

HOSTED_URL = "https://integrate.api.nvidia.com/v1"


class NimLLM:
    provider = "nim"

    def __init__(self, model: str, base_url: str, api_key: str = "", timeout_s: float = 25.0,
                 transport: httpx.BaseTransport | None = None):
        self.model = model
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._client = httpx.Client(base_url=base_url.rstrip("/"), headers=headers, timeout=timeout_s,
                                    transport=transport or provider_transport())

    def _request(self, method: str, path: str, **kw) -> httpx.Response:
        try:
            r = self._client.request(method, path, **kw)
        except httpx.TimeoutException as e:
            raise LLMError("timeout", "NVIDIA NIM did not respond in time.") from e
        except httpx.HTTPError as e:
            raise LLMError("unreachable", "Could not reach the NVIDIA NIM endpoint.") from e
        if r.status_code in (401, 403):
            raise LLMError("auth", "NVIDIA NIM rejected the API key (check NIM_API_KEY).")
        if r.status_code == 404:
            raise LLMError("model_unavailable", f"Model '{self.model}' or the NIM endpoint was not found.")
        if r.status_code == 429:
            try:
                wait = float(r.headers.get("retry-after", ""))
            except ValueError:
                wait = None
            raise LLMError("rate_limited", "NVIDIA NIM rate limit reached.", wait)
        return r

    def complete(self, messages: list[dict], *, json_mode: bool = True, max_tokens: int = 1500) -> str:
        body = {"model": self.model, "messages": messages, "temperature": 0, "max_tokens": max_tokens}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        r = self._request("POST", "/chat/completions", json=body)
        if r.status_code in (400, 422) and json_mode and "response_format" in r.text:
            body.pop("response_format")          # model without JSON mode: rely on prompt + validation
            r = self._request("POST", "/chat/completions", json=body)
        if r.status_code >= 400:
            raise LLMError("service_error", f"NVIDIA NIM returned an error (HTTP {r.status_code}).")
        try:
            data = r.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as e:
            raise LLMError("bad_output", "NVIDIA NIM returned an unexpected response.") from e
        usage = data.get("usage") or {}
        record_tokens(usage.get("prompt_tokens"), usage.get("completion_tokens"))
        if not content:
            raise LLMError("bad_output", "NVIDIA NIM returned an empty response.")
        return content

    def list_models(self) -> list[str]:
        r = self._request("GET", "/models")
        if r.status_code >= 400:
            raise LLMError("service_error", f"NVIDIA NIM returned an error (HTTP {r.status_code}).")
        try:
            return sorted(m["id"] for m in r.json()["data"])
        except (ValueError, KeyError, TypeError) as e:
            raise LLMError("bad_output", "NVIDIA NIM returned an unexpected model list.") from e


def build_nim(s: Settings):
    key = s.nim_api_key.get_secret_value().strip() if s.nim_api_key else ""
    base = s.nim_base_url.strip() or HOSTED_URL
    if not s.nim_model.strip():
        return NullLLM("NIM_MODEL is not set in backend/.env.")
    if not key and base == HOSTED_URL:           # self-hosted NIM containers may not require a key
        return NullLLM("NIM_API_KEY is not set in backend/.env.")
    return NimLLM(s.nim_model.strip(), base, key, s.groq_timeout_s)
