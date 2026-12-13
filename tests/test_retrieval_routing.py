"""Hybrid search, compatibility, routing, follow-ups and confidence. No model weights or network needed."""
import json
from pathlib import Path

import pytest

from app.core.config import get_settings
from app.services.compatibility import module_pair
from app.services.mentions import find_mentions
from app.services.retrieval.bm25 import BM25, expand, terms
from app.services.retrieval.index import SearchIndex


@pytest.fixture(autouse=True)
def keyword_only(monkeypatch):
    monkeypatch.setattr(get_settings(), "embeddings", "off")


class _LLM:
    model = "fake"

    def __init__(self, understanding):
        self.u, self.calls = understanding, 0

    def complete(self, messages, **_):
        self.calls += 1
        if "(UNDERSTAND)" in messages[0]["content"]:
            return json.dumps(self.u)
        return json.dumps({"answer": "no citations"})   # forces the catalog-value fallback


@pytest.fixture
def ask(client):
    saved = client.app.state.llm

    def _ask(llm, message, history=()):
        client.app.state.llm = llm
        r = client.post("/api/assistant/chat", json={"message": message, "history": list(history)})
        assert r.status_code == 200, r.text
        return r.json()

    yield _ask
    client.app.state.llm = saved


def test_bm25_ranks_the_matching_document_first():
    s = BM25(["orin module memory", "industrial system with PoE ports"]).scores(terms("PoE system"))
    assert s[1] > s[0] == 0
    assert "gmsl" in expand("camera inputs")


def test_hybrid_search_finds_products_and_respects_requirements(client):
    r = client.post("/api/search/hybrid", json={"query": "GMSL camera system"}).json()
    assert r["mode"] == "keyword" and "EAC-2100" in [h["product"]["name"] for h in r["hits"][:3]]
    assert any(m["source"]["page"] for h in r["hits"] for m in h["matches"])
    f = client.post("/api/search/hybrid", json={"query": "Jetson module", "requirements": {"min_ram_gb": 64}, "limit": 20}).json()
    assert f["excluded_by_requirements"] > 0
    assert all(h["product"]["name"] != "Jetson Nano" for h in f["hits"])


def test_semantic_scores_are_fused_when_an_embedder_is_present(catalog):
    class Fake:
        name = "fake"

        def encode(self, texts):
            return [[1.0, 0.0] if "NRU-120S" in t else [0.0, 1.0] for t in texts]

    idx = SearchIndex(catalog, Path("does-not-exist"), Fake())
    hits = idx.search("NRU-120S")
    assert idx.mode == "keyword+semantic" and hits[0].matched_by == ["keyword", "semantic"]


def test_mentions_distinguish_exact_and_ambiguous_names(catalog):
    exact = find_mentions(catalog, "does the NRU-120S use the AGX Xavier 32GB?")
    assert [[p.name for p in c] for c in exact] == [["NRU-120S"], ["Jetson AGX Xavier 32GB"]]
    vague = find_mentions(catalog, "systems for Jetson AGX Orin")
    assert len(vague) == 1 and len(vague[0]) > 1


def test_module_compatibility_never_infers_from_absence(catalog):
    get = lambda n: next(p for p in catalog.products.values() if p.name == n)
    assert module_pair(get("NRU-120S"), get("Jetson AGX Xavier 32GB")).verdict == "LISTED"
    assert module_pair(get("EAC-2100"), get("Jetson Xavier NX 16GB")).verdict == "SAME_FAMILY_UNCONFIRMED"
    assert module_pair(get("NRU-120S"), get("Jetson Nano")).verdict == "NOT_STATED"
    assert module_pair(get("Jetson Nano"), get("Jetson TX2")).verdict == "NOT_A_PAIR"


def test_compatibility_question_is_answered_without_a_model_call(ask):
    llm = _LLM({})
    j = ask(llm, "Is the NRU-120S compatible with Jetson AGX Xavier 32GB?")
    assert llm.calls == 0 and j["route"] == "compatibility" and j["telemetry"]["llm_calls"] == 0
    assert "lists this module" in j["answer"] and j["sources"][0]["source"]["page"] >= 1
    assert j["confidence"]["level"] in ("high", "medium") and j["follow_ups"]


def test_requirement_compatibility_endpoint(client):
    ids = {p["name"]: p["product_id"] for p in client.get("/api/products?limit=100").json()["items"]}
    body = {"product_id": ids["Jetson Orin NX 16GB"], "requirements": {"min_temp_c_lt": -20}}
    assert client.post("/api/compatibility", json=body).json()["overall"] == "UNVERIFIED"
    body["requirements"] = {"min_ram_gb": 64}
    assert client.post("/api/compatibility", json=body).json()["overall"] == "INCOMPATIBLE"


def test_follow_up_takes_the_product_from_history(ask):
    history = [{"role": "user", "content": "Tell me about the Jetson Orin NX 16GB"}, {"role": "assistant", "content": "..."}]
    j = ask(_LLM({"intent": "spec_lookup", "attribute": "memory"}), "what about its memory?", history)
    assert [p["name"] for p in j["products"]] == ["Jetson Orin NX 16GB"]
    assert any(t.startswith("context:") for t in j["trace"])


def test_vague_recommendation_shows_search_matches_as_unconfirmed(ask):
    j = ask(_LLM({"intent": "recommend"}), "something with GMSL cameras")
    assert j["route"] == "retrieval" and "not confirmed recommendations" in j["answer"]
    assert set(j["product_statuses"].values()) == {"UNVERIFIED"} and j["confidence"]["level"] == "low"


def test_semantic_warm_up_never_blocks_and_switches_mode_when_ready(catalog, monkeypatch):
    import threading
    from app.services.retrieval import index as ix

    gate = threading.Event()

    class Slow:
        name = "slow"

        def encode(self, texts):
            gate.wait(5)
            return [[1.0] for _ in texts]

    monkeypatch.setattr(ix, "load_embedder", lambda mode: Slow())
    idx = SearchIndex(catalog, Path("does-not-exist"))
    idx.warm_in_background("auto")
    assert idx.mode == "keyword" and idx.search("NRU-120S")        # served while the model is still loading
    gate.set()
    for _ in range(100):
        if idx.mode == "keyword+semantic":
            break
        threading.Event().wait(0.05)
    assert idx.mode == "keyword+semantic"
