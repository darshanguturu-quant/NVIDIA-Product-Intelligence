"""Regression tests for defects found in the full code audit. Each test reproduces the original failing input."""
import json

import openpyxl
import pytest

from app.core.errors import CatalogError
from app.models.domain import Product, Spec
from app.services import criteria
from app.services.assistant.answer import normalize_citations, verify
from app.services.assistant.resolve import resolve, resolve_one
from app.services.assistant.tools import Evidence
from app.services.catalog import Catalog
from app.services.llm import GroqLLM
from app.services.parsing import parse_quantity
from test_assistant import FakeLLM, _Completions, _resp  # noqa: F401  (shared test doubles)
import groq


# ---------------- product resolution must never substitute a different product
@pytest.mark.parametrize("name", ["Jetson Orin NX 8GB", "Jetson AGX Orin 16GB", "Jetson Orin Nano 4GB", "Jetson AGX Xavier 64GB",
                                  "Jetson Xavier NX 8GB", "Jetson Nano 2GB"])
def test_unknown_capacity_variant_is_not_silently_replaced(catalog, name):
    cands, exact = resolve_one(catalog, name)
    assert exact is False                                   # at most a "did you mean" suggestion, never a confident match
    assert resolve(catalog, [name]).resolved == []


def test_typo_of_a_real_name_still_resolves(catalog):
    assert [p.product_id for p in resolve(catalog, ["Jetson Orin NX 16 GB", "jetson agx orin 64gb"]).resolved] == [
        "NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"]


def test_assistant_asks_instead_of_answering_about_another_product(client):
    saved = client.app.state.llm
    client.app.state.llm = FakeLLM({"intent": "spec_lookup", "product_names": ["Jetson Orin NX 8GB"], "attribute": "memory"})
    try:
        j = client.post("/api/assistant/chat", json={"message": "memory of orin nx 8gb?"}).json()
        assert j["clarification"] and "not in the catalog" in j["clarification"]["question"]
        assert j["sources"] == [] and j["grounding"]["status"] == "deterministic"
    finally:
        client.app.state.llm = saved


# ---------------- verifier: the exploits found by the audit
def _ev(catalog, *pairs, statuses=None):
    ev = Evidence("rank")
    for pid, attr in pairs:
        p = catalog.products[pid]
        ev.add_product(p)
        ev.fact(p.get(attr), p)
    ev.statuses = statuses or {}
    return ev


def test_question_number_cannot_launder_a_wrong_value(catalog):
    ev = _ev(catalog, ("NVIDIA_IGX_Orin_700", "Memory"))            # 64 GB
    sid = ev.facts[0]["id"]
    q = "Which products have at least 16GB RAM?"
    assert verify(f"IGX Orin 700 has 16 GB of memory [{sid}].", ev, q)          # 16 only appears in the question
    assert verify(f"IGX Orin 700 has 64 TFLOPS [{sid}].", ev, q)                # right number, wrong unit
    assert not verify(f"IGX Orin 700 has 64 GB of memory [{sid}].", ev, q)
    assert not verify(f"IGX Orin 700 has 64 GB of memory [{sid}], above the requested 16 GB.", ev, q)   # threshold phrase is allowed


def test_claim_about_product_a_cannot_cite_product_b(catalog):
    ev = _ev(catalog, ("NVIDIA_Jetson_Orin_NX_16GB", "Memory"), ("NVIDIA_Jetson_AGX_Orin_64GB", "Memory"))
    nx, agx = ev.facts[0]["id"], ev.facts[1]["id"]
    assert verify(f"Jetson Orin NX 16GB has 64 GB of memory [{agx}].", ev, "q")
    assert not verify(f"Jetson Orin NX 16GB has 16 GB of memory [{nx}] and AGX Orin 64GB has 64 GB [{agx}].", ev, "q")


def test_hedge_must_be_explicit_and_per_line(catalog):
    st = {"Jetson Orin NX 16GB": "UNVERIFIED"}
    ev = _ev(catalog, ("NVIDIA_Jetson_Orin_NX_16GB", "Memory"), statuses=st)
    sid = ev.facts[0]["id"]
    assert verify(f"Jetson Orin NX 16GB matches your requirement and there is no better option [{sid}].", ev, "q")
    assert verify(f"Jetson Orin NX 16GB matches the requirement without any issue [{sid}].", ev, "q")
    assert verify("- Jetson Orin NX 16GB is a good match\n- Jetson Orin Nano 8GB: not verified", ev, "q")   # a hedge on another bullet does not excuse this one
    assert not [p for p in verify("Jetson Orin NX 16GB is not a confirmed match; the catalog could not verify it.", ev, "q") if "unconfirmed" in p]


def test_citation_after_full_stop_and_comma_numbers(catalog):
    ev = _ev(catalog, ("NVIDIA_Jetson_AGX_Orin_64GB", "Memory"))
    sid = ev.facts[0]["id"]
    assert not verify(f"AGX Orin 64GB has 64 GB of memory. [{sid}]", ev, "q")
    assert not verify(f"For example, e.g. AGX Orin 64GB has 64 GB [{sid}].", ev, "q")


def test_citation_normalisation_variants():
    assert normalize_citations("x [S0001 S0002] y [S000123]") == "x [S0001][S0002] y [S000123]"


def test_non_text_answer_is_rejected_not_stringified(ask):
    class Odd(FakeLLM):
        def complete(self, messages, **k):
            if "(UNDERSTAND)" in messages[0]["content"]:
                return super().complete(messages, **k)
            return json.dumps({"answer": {"text": "64 GB [S0001]"}})
    j = ask(Odd({"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "memory"}), "memory?")
    assert j["grounding"]["status"] == "template_fallback"


# ---------------- assistant evidence scoping
def test_rank_never_ranks_unverified_products(ask):
    j = ask(FakeLLM({"intent": "rank", "requirements": {"manufacturer": "Aetina"}, "rank_by": ["ai_tops"]}), "highest AI by Aetina?")
    assert {p["product_id"] for p in j["products"]} <= {"Aetina_AIB_MN33_S1"}
    assert any("could not be verified" in l for l in j["limitations"])


def test_rank_honours_super_mode_and_labels_it(ask):
    j = ask(FakeLLM({"intent": "rank", "requirements": {"category": ["module"], "mode": "super"}, "rank_by": ["ai_tops"], "limit": 5}), "highest super mode TOPS")
    attrs = {s["source"]["attribute"] for s in j["sources"]}
    assert attrs and all("Super mode" in a for a in attrs if "Max AI" in a)          # only Super-mode rows, never mixed with base rows


def test_mixed_categories_are_called_out(ask):
    j = ask(FakeLLM({"intent": "filter", "requirements": {"min_ram_gb": 16}}), "which have 16GB?")
    assert any("mix different kinds of products" in l for l in j["limitations"])


def test_chat_response_reports_product_statuses(ask):
    j = ask(FakeLLM({"intent": "recommend", "requirements": {"category": ["system"], "min_gmsl_inputs": 4}}), "gmsl system")
    assert j["product_statuses"]["Vecow_EAC_2100"] == "CONFIRMED"
    assert j["product_statuses"]["Aetina_AIB_MN33_S1"] == "UNVERIFIED"


def test_truncated_compare_says_so(ask):
    j = ask(FakeLLM({"intent": "compare", "product_names": ["Vecow EAC-2100", "Neousys NRU-120S", "Seeed reComputer Industrial J2012"]}), "compare systems")
    assert any("further catalog value" in l or "differing attributes are shown" in l for l in j["limitations"])


# ---------------- deterministic services
def test_parse_quantity_edge_cases():
    assert parse_quantity("10-25 W") == parse_quantity("10–25 W") and parse_quantity("10-25 W").high == 25
    assert parse_quantity("−25 °C").low == -25                         # unicode minus keeps its sign
    assert parse_quantity("-25 °C").low == -25 and parse_quantity("16 GB.").unit == "GB"


def test_punctuation_only_queries_do_not_match_everything(client):
    assert client.get("/api/search", params={"q": "-"}).status_code == 422
    assert client.get("/api/search", params={"q": " / _ "}).status_code == 422
    assert client.get("/api/products", params={"q": "-"}).json()["total"] == 20      # no usable text filter: plain list, not a fake search


def test_plain_list_has_no_criteria_payload(client):
    assert client.get("/api/products").json()["criteria"] == {}


def test_recommend_requires_a_real_requirement(client):
    r = client.post("/api/recommend", json={"requirements": {"ai_metric": "AI_TOPS"}})
    assert r.status_code == 422 and r.json()["error"]["code"] == "NO_REQUIREMENTS"
    assert client.post("/api/recommend", json={"requirements": {"mode": "super"}}).status_code == 422


def test_compare_mode_signature_and_unknown_attribute_warning(client):
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_AGX_Orin_64GB", "NVIDIA_Jetson_AGX_Orin_32GB"],
                                          "attributes": ["Max AI Performance (TOPS)", "bogus attribute"]}).json()
    row = j["rows"][0]
    assert row["directly_comparable"] is True            # both INT8 sparse; "Base" vs unlabelled is not a real difference
    assert any("bogus attribute" in w for w in j["warnings"])


def test_fp4_sparsity_wording_is_preserved(catalog):
    f = next(f for f in catalog.products["NVIDIA_IGX_T5000"].figures if f.metric == "FP4_TFLOPS")
    assert f.basis.sparsity == "sparse" and "sparse" in (f.basis.text or "")


def test_cellular_no_is_not_a_match():
    p = Product("x", "X", "x.pdf", 1, None, specs=[Spec("S1", "x", "Connectivity", "Cellular", "No", "x.pdf", 1)])
    assert criteria._cellular(p, "any").status == "NOT_MET"


def test_health_does_not_leak_server_paths(client):
    c = client.get("/api/health").json()["catalog"]
    assert "path" not in c and c["file"] == "nvidia_product_catalog.xlsx"


def test_oversized_inputs_are_rejected(client):
    assert client.get("/api/products", params={"q": "x" * 201}).status_code == 422
    assert client.get("/api/products", params={"platform": "x" * 101}).status_code == 422
    assert client.post("/api/compare", json={"product_ids": ["a" * 121, "b"]}).status_code == 422


# ---------------- error plumbing
def test_rate_limit_has_retry_after_header_and_busy_guard(client):
    saved = client.app.state.llm
    client.app.state.llm = FakeLLM({"intent": "out_of_scope"}, fail_on="understand")
    try:
        r = client.post("/api/assistant/chat", json={"message": "q"})
        assert r.status_code == 429 and r.headers["retry-after"] == "7"
        from app.api import assistant as a
        held = [a._SLOTS.acquire(blocking=False) for _ in range(4)]
        try:
            r = client.post("/api/assistant/chat", json={"message": "q"})
            assert r.status_code == 429 and r.json()["error"]["code"] == "ASSISTANT_BUSY"
            ev = client.post("/api/assistant/chat/stream", json={"message": "q"}).text
            assert "ASSISTANT_BUSY" in ev
        finally:
            for ok in held:
                if ok:
                    a._SLOTS.release()
    finally:
        client.app.state.llm = saved


def test_parameter_fallback_does_not_consume_the_only_attempt():
    g = GroqLLM("k", "openai/gpt-oss-120b", 5, 1)
    g._client = type("C", (), {"chat": type("Ch", (), {"completions": _Completions(
        [groq.BadRequestError("reasoning_effort is not supported", response=_resp(400), body=None), '{"ok":1}'])})()})()
    assert g.complete([{"role": "user", "content": "x"}]) == '{"ok":1}'


# ---------------- catalog validation
def _wb(tmp_path, flag_row=None, extra_spec=None):
    wb = openpyxl.Workbook(); wb.active.title = "Products"
    wb["Products"].append(["product_id", "product_name", "source_pdf", "pages", "datasheet_summary"]); wb["Products"].append(["p1", "P1", "p1.pdf", 1, "s"])
    wb.create_sheet("Specifications").append(["spec_id", "product_id", "spec_type", "attribute", "value", "source_pdf", "page", "flag_ids"])
    wb["Specifications"].append(["S1", "p1", "Memory", "Memory", "8 GB", "p1.pdf", 1, None])
    if extra_spec:
        wb["Specifications"].append(extra_spec)
    wb.create_sheet("Flags").append(["flag_id", "product_id", "severity", "kind", "attribute", "message", "source_pdf", "page"])
    if flag_row:
        wb["Flags"].append(flag_row)
    p = tmp_path / "c.xlsx"; wb.save(p); return p


def test_catalog_rejects_bad_severity_duplicates_and_pages(tmp_path):
    with pytest.raises(CatalogError, match="severity"):
        Catalog.load(_wb(tmp_path, ["F1", "p1", "SEVERE", "k", None, "m", "p1.pdf", 1]))
    with pytest.raises(CatalogError, match="Duplicate spec_id"):
        Catalog.load(_wb(tmp_path, extra_spec=["S1", "p1", "Memory", "Memory", "9 GB", "p1.pdf", 1, None]))
    with pytest.raises(CatalogError, match="page"):
        Catalog.load(_wb(tmp_path, extra_spec=["S2", "p1", "Memory", "Other", "9", "p1.pdf", "n/a", None]))
    with pytest.raises(CatalogError, match="page"):
        Catalog.load(_wb(tmp_path, extra_spec=["S2", "p1", "Memory", "Other", "9", "p1.pdf", 0, None]))


@pytest.fixture
def ask(client):
    saved = client.app.state.llm

    def _ask(llm, message="q"):
        client.app.state.llm = llm
        r = client.post("/api/assistant/chat", json={"message": message})
        assert r.status_code == 200, r.text
        return r.json()
    yield _ask
    client.app.state.llm = saved


def test_dimensions_written_differently_from_the_catalog_still_verify(catalog):
    ev = _ev(catalog, ("NVIDIA_Jetson_AGX_Orin_64GB", "Form Factor"), ("NVIDIA_Jetson_Orin_NX_16GB", "Form Factor"))
    a, b = ev.facts[0]["id"], ev.facts[1]["id"]            # "699-pin B2B (100x87mm)" and "260-pin SO-DIMM (69.6x45mm)"
    text = f"Form factor: 699\u2011pin B2B 100\u00d787\u202fmm [{a}] vs 260\u2011pin SO\u2011DIMM 69.6\u00d745\u202fmm [{b}]"
    assert verify(text.replace("Form factor:", "AGX Orin 64GB:", 0), ev, "q") == []
    assert verify(f"Form factor: 100\u00d788 mm [{a}]", ev, "q")                     # a wrong dimension is still caught
    assert verify(f"Form factor: 100x87 mm [{a}] vs 69.6x45mm [{b}]", ev, "q") == []  # ASCII "x": 69.6 is not read as "69"
    assert verify(f"Form factor: 69.5x45mm [{b}]", ev, "q")


@pytest.mark.parametrize("query", ["min_temp_c_lt=nan", "max_temp_c_gte=nan", "max_power_w=inf", "min_ram_gb=inf"])
def test_non_finite_filter_values_are_rejected(client, query):
    r = client.get(f"/api/products?{query}")
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_REQUEST"


# ---------------- verifier: models write minus signs and ranges with typographic dashes
MINUS_SIGNS = ["-", "−", "–", "‐", "‑", "‒"]   # ASCII, minus, en dash, hyphen, non-breaking, figure dash


@pytest.mark.parametrize("dash", MINUS_SIGNS)
def test_negative_temperature_verifies_with_any_minus_sign(catalog, dash):
    ev = _ev(catalog, ("Aetina_AIB_MN33_S1", "Min Operating Temp (device)"))  # -25 °C
    sid, q = ev.facts[0]["id"], f"Which products operate below {dash}20 °C?"
    assert verify(f"AIB-MN33-S1 operates down to {dash}25 °C [{sid}], below the requested {dash}20 °C.", ev, q) == []
    assert verify(f"AIB-MN33-S1 operates down to 25 °C [{sid}].", ev, q)            # dropped sign is still wrong
    assert verify(f"AIB-MN33-S1 operates down to {dash}40 °C [{sid}].", ev, q)      # wrong figure is still wrong
    assert verify(f"AIB-MN33-S1 operates down to {dash}25 °C.", ev, "q")            # still needs its citation


@pytest.mark.parametrize("dash", MINUS_SIGNS)
def test_range_dash_is_not_read_as_a_minus_sign(catalog, dash):
    ev = _ev(catalog, ("NVIDIA_Jetson_Orin_NX_16GB", "Power Envelope"))      # 10–25 W
    sid = ev.facts[0]["id"]
    assert verify(f"Jetson Orin NX 16GB draws 10{dash}25 W [{sid}].", ev, "q") == []
    assert verify(f"Jetson Orin NX 16GB draws {dash}25 W [{sid}].", ev, "q")     # an invented negative is rejected
