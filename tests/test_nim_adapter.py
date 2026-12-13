"""NIM adapter against a mock HTTP transport. No NVIDIA endpoint is contacted."""
import json

import httpx
import pytest

from app.core.config import Settings
from app.services.llm import LLMError, NullLLM, build_llm, track_usage
from app.services.nim import NimLLM


def llm(handler):
    return NimLLM("meta/test-model", "http://nim.local/v1", "k", transport=httpx.MockTransport(handler))


def ok(content="{}", usage=None):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}], "usage": usage})


def test_request_shape_and_token_capture():
    seen = []

    def handler(req):
        seen.append((str(req.url), req.headers["authorization"], json.loads(req.content)))
        return ok('{"a":1}', {"prompt_tokens": 7, "completion_tokens": 2})

    with track_usage() as u:
        assert llm(handler).complete([{"role": "user", "content": "x"}], max_tokens=9) == '{"a":1}'
    url, auth, body = seen[0]
    assert url == "http://nim.local/v1/chat/completions" and auth == "Bearer k"
    assert body["model"] == "meta/test-model" and body["max_tokens"] == 9 and body["response_format"] == {"type": "json_object"}
    assert (u.prompt_tokens, u.completion_tokens) == (7, 2)


def test_json_mode_is_dropped_for_models_that_reject_it():
    bodies = []

    def handler(req):
        bodies.append(json.loads(req.content))
        return httpx.Response(400, text="response_format unsupported") if "response_format" in bodies[-1] else ok()

    assert llm(handler).complete([]) == "{}" and len(bodies) == 2


@pytest.mark.parametrize("status,kind", [(401, "auth"), (404, "model_unavailable"), (429, "rate_limited"), (500, "service_error")])
def test_http_errors_are_mapped(status, kind):
    with pytest.raises(LLMError) as e:
        llm(lambda _: httpx.Response(status, headers={"retry-after": "3"})).complete([])
    assert e.value.kind == kind


def test_network_failure_and_model_list():
    def down(_):
        raise httpx.ConnectError("no")

    with pytest.raises(LLMError) as e:
        llm(down).complete([])
    assert e.value.kind == "unreachable"
    assert llm(lambda _: httpx.Response(200, json={"data": [{"id": "b"}, {"id": "a"}]})).list_models() == ["a", "b"]


def test_nim_is_optional_and_needs_configuration():
    base = dict(llm_provider="nim", _env_file=None)
    assert isinstance(build_llm(Settings(**base)), NullLLM)
    assert "NIM_API_KEY" in build_llm(Settings(nim_model="m", **base)).reason
    assert build_llm(Settings(nim_model="m", nim_api_key="k", **base)).provider == "nim"
    assert build_llm(Settings(nim_model="m", nim_base_url="http://localhost:8000/v1", **base)).provider == "nim"
