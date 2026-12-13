"""Provider selection and per-request usage measurement. No network calls."""
import json
from types import SimpleNamespace as NS

import pytest

from app.core.config import Settings
from app.services.llm import GroqLLM, LLMError, MeteredLLM, NullLLM, build_llm, track_usage


class _Fake:
    model = "fake"
    provider = "fake"

    def __init__(self, reply):
        self.reply = reply

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


def _groq_returning(usage):
    g = GroqLLM("k", "m", 5, 1)
    reply = NS(choices=[NS(message=NS(content="{}"))], usage=usage)
    g._client = NS(chat=NS(completions=NS(create=lambda **_: reply)))
    return g


def test_tokens_from_the_provider_are_accumulated():
    llm = MeteredLLM(_groq_returning(NS(prompt_tokens=10, completion_tokens=3)))
    with track_usage() as u:
        llm.complete([])
        llm.complete([])
    assert (u.calls, u.errors, u.prompt_tokens, u.completion_tokens) == (2, 0, 20, 6) and u.llm_ms >= 0


def test_tokens_stay_unknown_when_not_reported():
    with track_usage() as u:
        MeteredLLM(_groq_returning(None)).complete([])
    assert u.calls == 1 and u.prompt_tokens is None and u.completion_tokens is None


def test_errors_are_counted_and_reraised():
    with track_usage() as u:
        with pytest.raises(LLMError):
            MeteredLLM(_Fake(LLMError("timeout", "x"))).complete([])
    assert (u.calls, u.errors) == (1, 1)


def test_provider_is_selected_by_setting():
    assert isinstance(build_llm(Settings(llm_provider="groq", groq_api_key=None, _env_file=None)), NullLLM)
    with pytest.raises(ValueError, match="Unknown LLM_PROVIDER"):
        build_llm(Settings(llm_provider="nope", _env_file=None))


def test_chat_response_carries_telemetry(client):
    saved = client.app.state.llm
    client.app.state.llm = _Fake(json.dumps({"intent": "out_of_scope"}))
    try:
        t = client.post("/api/assistant/chat", json={"message": "tell me a joke"}).json()["telemetry"]
    finally:
        client.app.state.llm = saved
    assert t["provider"] == "fake" and t["llm_calls"] == 1 and t["prompt_tokens"] is None and t["total_ms"] >= t["llm_ms"]
