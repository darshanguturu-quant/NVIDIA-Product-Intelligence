"""Assistant tests use a scripted fake LLM. No Groq credits are consumed."""
import json
import re

import groq
import httpx
import pytest

from app.core.config import Settings
from app.services.assistant.resolve import resolve
from app.services.llm import GroqLLM, LLMError, NullLLM, build_llm, extract_json


def evidence_of(messages):
    return json.loads(messages[1]["content"].split("EVIDENCE_JSON:\n")[1].split("\n\nWrite")[0])


def good_answer(ev):
    """What a well-behaved model would write: headline + cited facts, unconfirmed products hedged."""
    head = ev["headline"]
    bare = head
    for name in {f["product"] for f in ev["facts"]} | set(ev["product_status"]):
        bare = bare.replace(name, "")
    parts = [f"**Answer** {head}" if not re.search(r"\d", bare) else "**Answer** The cited catalog values answer the question."]
    for f in ev["facts"][:12]:
        st = ev["product_status"].get(f["product"], "CONFIRMED")
        tail = "" if st == "CONFIRMED" else " (not a confirmed match; could not be verified)"
        parts.append(f"- {f['product']}: {f['attribute']} = {f['value']} [{f['id']}]{tail}")
    return "\n".join(parts)


class FakeLLM:
    model = "fake-model"

    def __init__(self, understanding, answer_fn=good_answer, answers=None, fail_on=None):
        self.u, self.answer_fn, self.answers, self.fail_on = understanding, answer_fn, list(answers or []), fail_on
        self.calls = []

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        stage = "understand" if "(UNDERSTAND)" in messages[0]["content"] else "answer"
        self.calls.append(stage)
        if self.fail_on == stage:
            raise LLMError("rate_limited", "Groq rate limit reached (free tier).", 7.0)
        if stage == "understand":
            return self.u if isinstance(self.u, str) else json.dumps(self.u)
        if self.answers:
            return json.dumps({"answer": self.answers.pop(0)})
        return json.dumps({"answer": self.answer_fn(evidence_of(messages))})

    def list_models(self):
        return ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]


@pytest.fixture
def ask(client):
    saved = client.app.state.llm

    def _ask(llm, message="q", history=None, expect=200):
        client.app.state.llm = llm
        r = client.post("/api/assistant/chat", json={"message": message, "history": history or []})
        assert r.status_code == expect, r.text
        return r.json()

    yield _ask
    client.app.state.llm = saved


def cited_pairs(j):
    return {(c["source"]["datasheet"], c["source"]["page"]) for c in j["sources"]}


# ---------------- the five demo query categories
def test_demo1_highest_ai_performance_module(ask):
    j = ask(FakeLLM({"intent": "rank", "requirements": {"category": ["module"], "platform": "Jetson"},
                     "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}),
            "Which NVIDIA Jetson module offers the highest AI performance?")
    assert j["intent"] == "rank" and j["grounding"]["status"] == "verified"
    assert "Jetson AGX Thor T5000" in j["answer"] and "1,035 TOPS" in j["answer"] and "2,070 TFLOPS" in j["answer"]
    assert ("NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf", 1) in cited_pairs(j)
    assert "**Sources**" in j["answer"] and re.search(r"\[1\] NVIDIA_\w+_datasheet\.pdf, page 1", j["answer"])
    lim = " ".join(j["limitations"])
    assert "never converted or merged" in lim and "no precision/sparsity basis stated" in lim
    assert not any(p["category"] != "module" for p in j["products"])  # modules only; no IGX board kit / systems


def test_demo2_comparison(ask):
    j = ask(FakeLLM({"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "AGX Orin 64GB"]}),
            "Compare Jetson Orin NX 16GB and AGX Orin 64GB")
    assert j["intent"] == "compare" and j["grounding"]["status"] == "verified"
    assert {p["product_id"] for p in j["products"]} == {"NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"}
    assert {d for d, _ in cited_pairs(j)} == {"NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf", "NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf"}
    assert "16 GB" in j["answer"] and "64 GB" in j["answer"]
    assert any("not directly comparable" in l for l in j["limitations"])  # basis differences preserved


def test_demo3_temperature_filter(ask):
    j = ask(FakeLLM({"intent": "filter", "requirements": {"min_temp_c_lt": -20}}),
            "Which products operate below -20°C?")
    ids = {p["product_id"] for p in j["products"]}
    assert {"Aetina_AIB_MN33_S1", "AI_Blox_Blox_MX1010_1", "Neousys_NRU_120S"} <= ids
    assert "-25 °C" in j["answer"] and "-20 °C" not in j["answer"].split("**Limitations**")[0]
    lim = " ".join(j["limitations"])
    assert "could not be verified" in lim and "not confirmed matches" in lim      # 14 unverified products surfaced
    assert "conditional" in lim                                                    # operating-range caveat preserved
    assert "Vecow_EAC_2100" not in {p["product_id"] for p in j["products"]}     # Vecow's minimum is exactly -20 C: "below" is strict


def test_demo4_recommend_system_gmsl(ask):
    j = ask(FakeLLM({"intent": "recommend", "requirements": {"category": ["system"], "min_gmsl_inputs": 4}}),
            "Recommend an industrial edge AI system supporting four GMSL2 camera inputs")
    assert j["grounding"]["status"] == "verified"
    assert "Confirmed match: EAC-2100" in j["answer"]
    assert "GMSL Camera Inputs = 4" in j["answer"]
    assert ("Vecow_EAC_2100_datasheet.pdf", 2) in cited_pairs(j) or ("Vecow_EAC_2100_datasheet.pdf", 1) in cited_pairs(j)
    assert any("not a confirmed match" in l for l in j["limitations"])            # the others are only unverified


def test_demo5_unanswerable_price(ask):
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price"}),
            "What is the price of Jetson AGX Orin 64GB?")
    assert j["grounding"]["status"] == "verified"
    assert "no 'price'" in j["answer"].lower() and "$" not in j["answer"]
    assert j["sources"] == [] and any("no 'price'" in l for l in j["limitations"])
    assert {p["product_id"] for p in j["products"]} == {"NVIDIA_Jetson_AGX_Orin_64GB"}


def test_price_only_in_summary_is_labelled(ask):
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin Nano Super Developer Kit"], "attribute": "$249"}),
            "How much?")
    assert j["sources"] and "summary" in j["answer"].lower()


def test_spec_lookup_found_cites_datasheet_page(ask):
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "memory"}), "How much memory?")
    assert j["sources"][0]["source"]["page"] == 1 and "16 GB" in j["answer"]
    assert j["sources"][0]["source"]["datasheet"] == "NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf"


# ---------------- grounding guards
def test_invented_number_is_rejected_then_fallback(ask):
    llm = FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "memory"},
                  answer_fn=lambda ev: f"AGX Orin 64GB has 128 GB of memory [{ev['facts'][0]['id']}].")
    j = ask(llm, "memory?")
    assert j["grounding"]["status"] == "template_fallback" and j["grounding"]["attempts"] == 2
    assert "128" not in j["answer"] and "64 GB" in j["answer"]
    assert llm.calls.count("answer") == 2


def test_retry_succeeds_on_second_attempt(ask):
    llm = FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "memory"},
                  answers=["It has 999 GB [S0001]."])  # 1st attempt invented; 2nd uses the grounded writer
    j = ask(llm, "memory?")
    assert j["grounding"]["status"] == "verified" and j["grounding"]["attempts"] == 2


def test_unknown_or_missing_citation_rejected(ask):
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "memory"},
                    answer_fn=lambda ev: "It has 64 GB [S9999]."), "memory?")
    assert j["grounding"]["status"] == "template_fallback"
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "memory"},
                    answer_fn=lambda ev: "It has 64 GB."), "memory?")
    assert j["grounding"]["status"] == "template_fallback" and "no [S...] citations" in j["grounding"]["checks"]


def test_unverified_product_never_presented_as_match(ask):
    bad = lambda ev: "The Aetina AIB-MN33-S1 supports four GMSL inputs and is a great match [S0001]."
    j = ask(FakeLLM({"intent": "recommend", "requirements": {"category": ["system"], "min_gmsl_inputs": 4}}, answer_fn=bad), "gmsl")
    assert j["grounding"]["status"] == "template_fallback"
    assert any("unconfirmed product" in c for c in j["grounding"]["checks"])
    line = next(l for l in j["answer"].splitlines() if "AIB-MN33-S1" in l)
    assert "NOT a confirmed match" in line or "does not meet" in line


def test_super_mode_and_basis_preserved_in_template(ask):
    j = ask(FakeLLM({"intent": "product_info", "product_names": ["Jetson Orin NX 16GB"]}, answer_fn=lambda ev: "no cites 77"), "tell me")
    a = j["answer"]
    assert "Max AI Performance, Super mode (TOPS) = 157 TOPS" in a and "Max AI Performance (TOPS) = 100 TOPS" in a


def test_out_of_scope_needs_no_llm_wording(ask):
    llm = FakeLLM({"intent": "out_of_scope"})
    j = ask(llm, "What's the weather?")
    assert j["grounding"]["status"] == "deterministic" and llm.calls == ["understand"]
    assert j["sources"] == []


def test_ambiguous_product_asks_clarification(ask):
    j = ask(FakeLLM({"intent": "compare", "product_names": ["Orin Nano", "Jetson Orin NX 16GB"]}), "compare")
    assert j["clarification"] and {o["product_id"] for o in j["clarification"]["options"]} == {
        "NVIDIA_Jetson_Orin_Nano_8GB", "NVIDIA_Jetson_Orin_Nano_Super_Developer_Kit"}


def test_unknown_product_is_reported_not_invented(ask):
    j = ask(FakeLLM({"intent": "compare", "product_names": ["Jetson Foo 9000", "Jetson Orin NX 16GB"]}), "compare")
    assert "couldn't find" in j["answer"] and j["sources"] == [] and j["grounding"]["status"] == "deterministic"


def test_invalid_understanding_is_handled(ask):
    llm = FakeLLM({"intent": "filter", "requirements": {"price_max": 5}})
    j = ask(llm, "cheap ones")
    assert j["intent"] == "unclear" and llm.calls == ["understand", "understand"]
    j = ask(FakeLLM("this is not json"), "x")
    assert j["intent"] == "unclear"


def test_understanding_cannot_inject_ids_or_values(ask):
    # model-supplied ids/specs are ignored: only names are resolved against the catalog
    j = ask(FakeLLM({"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "Jetson AGX Orin 64GB"],
                     "requirements": {}, "product_ids": ["x"], "memory": "999 GB"}), "compare")
    assert "999" not in j["answer"]


# ---------------- reliability / failures
@pytest.mark.parametrize("stage", ["understand", "answer"])
def test_rate_limit_returns_structured_error_no_answer(ask, stage):
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "memory"}, fail_on=stage),
            "memory?", expect=429)
    assert j["error"]["code"] == "LLM_RATE_LIMITED" and j["error"]["details"]["retry_after_seconds"] == 7.0
    assert "answer" not in j and "/api/products" in j["error"]["details"]["deterministic_endpoints"]


def test_not_configured_is_503_and_deterministic_apis_still_work(ask, client):
    j = ask(NullLLM(), "hello", expect=503)
    assert j["error"]["code"] == "LLM_NOT_CONFIGURED"
    client.app.state.llm = NullLLM()
    assert client.get("/api/products").status_code == 200
    assert client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2"]}).status_code == 200
    assert client.post("/api/recommend", json={"requirements": {"min_ram_gb": 8}}).status_code == 200


@pytest.mark.parametrize("kind,status,code", [("timeout", 504, "LLM_TIMEOUT"), ("auth", 503, "LLM_AUTH_FAILED"),
                                              ("model_unavailable", 503, "LLM_MODEL_UNAVAILABLE"),
                                              ("unreachable", 503, "LLM_UNREACHABLE")])
def test_error_kinds_map_to_http(ask, kind, status, code):
    class Boom:
        model = "m"
        def complete(self, *a, **k):
            raise LLMError(kind, "x")
    assert ask(Boom(), "q", expect=status)["error"]["code"] == code


def test_chat_request_validation(client):
    assert client.post("/api/assistant/chat", json={"message": ""}).status_code == 422
    assert client.post("/api/assistant/chat", json={"message": "x" * 1001}).status_code == 422
    assert client.post("/api/assistant/chat", json={}).status_code == 422


def test_status_endpoint(client):
    saved = client.app.state.llm
    try:
        client.app.state.llm = NullLLM()
        j = client.get("/api/assistant/status").json()
        assert j["configured"] is False and "GROQ_API_KEY" in j["message"]
        client.app.state.llm = FakeLLM({})
        j = client.get("/api/assistant/status").json()
        assert j["configured"] and j["model_available"] is False and "openai/gpt-oss-20b" in j["available_models"]
        client.app.state.llm.model = "openai/gpt-oss-120b"
        assert client.get("/api/assistant/status").json()["model_available"] is True
    finally:
        client.app.state.llm = saved


# ---------------- resolver
def test_resolver(catalog):
    r = resolve(catalog, ["AGX Orin 64GB", "orin nx 16gb", "Xavier NX", "Jetson Nano"])
    assert [p.product_id for p in r.resolved] == ["NVIDIA_Jetson_AGX_Orin_64GB", "NVIDIA_Jetson_Orin_NX_16GB",
                                                  "NVIDIA_Jetson_Xavier_NX_16GB", "NVIDIA_Jetson_Nano"]
    assert resolve(catalog, ["Orin Nano"]).ambiguous and resolve(catalog, ["warp drive"]).unresolved == ["warp drive"]
    assert resolve(catalog, ["Vecow EAC-2100"]).resolved[0].product_id == "Vecow_EAC_2100"


# ---------------- Groq wrapper (mocked SDK; no network)
def _resp(code, headers=None):
    return httpx.Response(code, headers=headers or {}, request=httpx.Request("POST", "https://api.groq.com/x"))


class _Completions:
    def __init__(self, seq):
        self.seq, self.calls = list(seq), []

    def create(self, **kw):
        self.calls.append(kw)
        r = self.seq.pop(0)
        if isinstance(r, Exception):
            raise r
        return type("R", (), {"choices": [type("C", (), {"message": type("M", (), {"content": r})()})()]})()


def _llm(seq, attempts=3, monkeypatch=None):
    g = GroqLLM("k", "m", 5, attempts)
    g._client = type("C", (), {"chat": type("Ch", (), {"completions": _Completions(seq)})()})()
    return g


@pytest.mark.parametrize("exc,kind", [
    (groq.RateLimitError("x", response=_resp(429), body=None), "rate_limited"),
    (groq.AuthenticationError("x", response=_resp(401), body=None), "auth"),
    (groq.APITimeoutError(request=httpx.Request("POST", "https://x")), "timeout"),
    (groq.APIConnectionError(request=httpx.Request("POST", "https://x")), "unreachable"),
    (groq.InternalServerError("x", response=_resp(500), body=None), "service_error"),
    (groq.NotFoundError("model not found", response=_resp(404), body=None), "model_unavailable"),
])
def test_groq_errors_mapped(exc, kind, monkeypatch):
    monkeypatch.setattr("time.sleep", lambda s: None)
    with pytest.raises(LLMError) as e:
        _llm([exc] * 3).complete([{"role": "user", "content": "x"}])
    assert e.value.kind == kind


def test_groq_retries_transient_then_succeeds(monkeypatch):
    sleeps = []
    monkeypatch.setattr("time.sleep", sleeps.append)
    g = _llm([groq.RateLimitError("x", response=_resp(429, {"retry-after": "2"}), body=None), '{"a":1}'])
    assert g.complete([{"role": "user", "content": "x"}]) == '{"a":1}' and sleeps == [2.0]


def test_groq_long_retry_after_is_surfaced_not_slept(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda s: pytest.fail("must not block the request"))
    g = _llm([groq.RateLimitError("x", response=_resp(429, {"retry-after": "60"}), body=None)])
    with pytest.raises(LLMError) as e:
        g.complete([{"role": "user", "content": "x"}])
    assert e.value.kind == "rate_limited" and e.value.retry_after == 60.0


def test_groq_auth_not_retried():
    g = _llm([groq.AuthenticationError("x", response=_resp(401), body=None)])
    with pytest.raises(LLMError):
        g.complete([{"role": "user", "content": "x"}])
    assert len(g._client.chat.completions.calls) == 1


def test_groq_json_mode_fallback():
    g = _llm([groq.BadRequestError("response_format json_object unsupported", response=_resp(400), body=None), '{"ok":true}'])
    assert g.complete([{"role": "user", "content": "x"}]) == '{"ok":true}'
    calls = g._client.chat.completions.calls
    assert "response_format" in calls[0] and "response_format" not in calls[1] and calls[0]["temperature"] == 0


def test_build_llm_requires_real_key():
    assert isinstance(build_llm(Settings(groq_api_key=None, _env_file=None)), NullLLM)
    assert isinstance(build_llm(Settings(groq_api_key="your-groq-api-key-here", _env_file=None)), NullLLM)
    g = build_llm(Settings(groq_api_key="abc", groq_model="m", _env_file=None))
    assert isinstance(g, GroqLLM) and g.model == "m"


def test_extract_json_tolerant():
    assert extract_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert extract_json('Sure! {"a": 1} done') == {"a": 1}
    for bad in ("", "nope", "[1]"):
        with pytest.raises(LLMError):
            extract_json(bad)


def test_no_secrets_in_repo():
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    for f in list(root.glob("backend/**/*.py")) + list(root.glob("backend/.env.example")) + list(root.glob("*.md")):
        assert "gsk_" not in f.read_text(encoding="utf-8", errors="ignore"), f
    ex = (root / "backend" / ".env.example").read_text()
    assert "GROQ_API_KEY=your-groq-api-key-here" in ex and "GROQ_MODEL=" in ex


def test_unparseable_answer_json_falls_back_to_template_not_fabrication(ask):
    class Junk(FakeLLM):
        def complete(self, messages, **k):
            if "(UNDERSTAND)" in messages[0]["content"]:
                return super().complete(messages, **k)
            return "not json at all"
    j = ask(Junk({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "memory"}), "memory?")
    assert j["grounding"]["status"] == "template_fallback" and "16 GB" in j["answer"]


def test_gpt_oss_gets_reasoning_effort_and_token_headroom_and_falls_back():
    g = GroqLLM("k", "openai/gpt-oss-120b", 5, 3)
    g._client = type("C", (), {"chat": type("Ch", (), {"completions": _Completions(
        [groq.BadRequestError("reasoning_effort is not supported", response=_resp(400), body=None), '{"ok":1}'])})()})()
    assert g.complete([{"role": "user", "content": "x"}], max_tokens=500) == '{"ok":1}'
    first, second = g._client.chat.completions.calls
    assert first["reasoning_effort"] == "low" and first["max_completion_tokens"] == 2000
    assert "reasoning_effort" not in second and second["max_completion_tokens"] == 500
    plain = GroqLLM("k", "some-llama", 5, 1)
    plain._client = type("C", (), {"chat": type("Ch", (), {"completions": _Completions(['{}'])})()})()
    plain.complete([{"role": "user", "content": "x"}], max_tokens=500)
    assert "reasoning_effort" not in plain._client.chat.completions.calls[0]


# ---------------- claim-level citation accuracy (regression: T4000 1,200 FP4 TFLOPS cited to its 600 TOPS fact)
def _rank_llm(answer_fn):
    return FakeLLM({"intent": "rank", "requirements": {"category": ["module"], "platform": "Jetson"},
                    "rank_by": ["ai_tops", "fp4_tflops"], "order": "desc", "limit": 3}, answer_fn=answer_fn)


def _fid(ev, product, attr_part):
    return next(f["id"] for f in ev["facts"] if f["product"] == product and attr_part in f["attribute"])


def test_regression_figure_cited_to_a_fact_that_does_not_contain_it_is_rejected(ask):
    def bad(ev):  # the earlier real-Groq defect: 1,200 TFLOPS rides on the citation of the 600 TOPS fact
        tops = _fid(ev, "Jetson T4000", "TOPS")
        return f"Jetson T4000 follows with 600 TOPS and 1,200 TFLOPS [{tops}]."
    j = ask(_rank_llm(bad), "highest AI performance?")
    assert j["grounding"]["status"] == "template_fallback"
    assert any("not supported by its own citation" in c and "1200" in c.replace(",", "") for c in j["grounding"]["checks"])


def test_each_figure_cited_to_its_own_fact_passes(ask):
    def good(ev):
        tops, fp4 = _fid(ev, "Jetson T4000", "TOPS"), _fid(ev, "Jetson T4000", "FP4")
        return f"Jetson T4000 lists 600 TOPS [{tops}] and 1,200 TFLOPS of FP4 performance [{fp4}]."
    j = ask(_rank_llm(good), "highest AI performance?")
    assert j["grounding"]["status"] == "verified"
    cites = {c["n"]: c["source"] for c in j["sources"]}
    assert [cites[1]["value"], cites[2]["value"]] == ["600 TOPS", "1,200 TFLOPS"]  # each [n] points at the value beside it
    assert "[1]" in j["answer"] and "[2]" in j["answer"]


def test_verify_unit_rules(catalog):
    from app.services.assistant.answer import verify
    from app.services.assistant.tools import Evidence
    ev = Evidence("rank")
    t4 = catalog.products["NVIDIA_Jetson_T4000"]
    tops = t4.get("Max AI Performance (TOPS)")
    fp4 = t4.get("Max FP4 AI Performance (TFLOPS)")
    ev.add_product(t4)
    ev.fact(tops, t4)
    ev.fact(fp4, t4)
    q = "q"
    assert verify(f"T4000: 600 TOPS [{tops.spec_id}]. FP4: 1,200 TFLOPS [{fp4.spec_id}].", ev, q) == []
    assert verify(f"T4000 offers 600 TOPS and 1,200 TFLOPS [{tops.spec_id}].", ev, q)            # same sentence, wrong citation
    assert verify(f"T4000 offers 600 TOPS [{tops.spec_id}][{fp4.spec_id}] and 1,200 TFLOPS.", ev, q) == []  # both cited in-sentence
    assert verify(f"T4000 offers 700 TOPS [{tops.spec_id}].", ev, q)                              # number in no cited fact
    assert verify("T4000 offers 600 TOPS.", ev, q)                                                 # uncited figure
    assert verify(f"The 1,200 TFLOPS figure appears below. T4000 has 600 TOPS [{tops.spec_id}].", ev, q)  # uncited first sentence


def test_citation_bracket_variants_are_normalised():
    from app.services.assistant.answer import normalize_citations as n
    assert n("-25 °C【S0061】【S0020】") == "-25 °C[S0061][S0020]"
    assert n("ok [S0061, S0020] and (S0368)") == "ok [S0061][S0020] and [S0368]"
    assert n("plain [1] text") == "plain [1] text"


def test_fullwidth_brackets_from_real_model_verify(ask):
    def fw(ev):
        f = ev["facts"][0]
        return f"{f['product']} has {f['value']}【{f['id']}】."
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "memory"}, answer_fn=fw), "memory?")
    assert j["grounding"]["status"] == "verified" and "[1]" in j["answer"] and "【" not in j["answer"]


def test_uncited_restatement_of_a_figure_in_explanation_is_rejected(ask):
    """Real-Groq defect: '**Explanation** ... minimum temperature of -25 C' with no citation in that sentence."""
    def bad(ev):
        f = ev["facts"][0]
        return f"- {f['product']}: {f['attribute']} = {f['value']} [{f['id']}]\n\n**Explanation**\nIt works down to {f['value']}, as listed."
    j = ask(FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "power envelope"}, answer_fn=bad), "power?")
    assert j["grounding"]["status"] == "template_fallback"


# ---------------- SSE streaming endpoint
def _events(text):
    out = []
    for block in text.strip().split("\n\n"):
        ev, data = block.split("\n", 1)
        out.append((ev.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return out


def test_stream_emits_stages_then_verified_result(client):
    saved = client.app.state.llm
    client.app.state.llm = FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 16GB"], "attribute": "memory"})
    try:
        r = client.post("/api/assistant/chat/stream", json={"message": "memory?"})
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
        ev = _events(r.text)
        stages = [(d["stage"], d["status"]) for k, d in ev if k == "stage"]
        assert stages == [("understand", "start"), ("understand", "done"), ("retrieve", "start"), ("retrieve", "done"),
                          ("write", "start"), ("write", "done"), ("verify", "done")]
        kind, result = ev[-1]
        assert kind == "result" and result["grounding"]["status"] == "verified" and result["sources"][0]["source"]["page"] == 1
        plain = client.post("/api/assistant/chat", json={"message": "memory?"}).json()
        assert plain["answer"] == result["answer"]                      # same pipeline, same verified answer
    finally:
        client.app.state.llm = saved


def test_stream_reports_llm_errors_as_an_event_not_an_answer(client):
    saved = client.app.state.llm
    client.app.state.llm = FakeLLM({"intent": "out_of_scope"}, fail_on="understand")
    try:
        ev = _events(client.post("/api/assistant/chat/stream", json={"message": "q"}).text)
        kind, data = ev[-1]
        assert kind == "error" and data["status"] == 429 and data["error"]["code"] == "LLM_RATE_LIMITED"
        assert data["error"]["details"]["retry_after_seconds"] == 7.0
        assert not any(k == "result" for k, _ in ev)
        client.app.state.llm = NullLLM()
        kind, data = _events(client.post("/api/assistant/chat/stream", json={"message": "q"}).text)[-1]
        assert kind == "error" and data["error"]["code"] == "LLM_NOT_CONFIGURED"
        assert client.post("/api/assistant/chat/stream", json={"message": ""}).status_code == 422
    finally:
        client.app.state.llm = saved
