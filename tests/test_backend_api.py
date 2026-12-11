from pathlib import Path

import pytest

from conftest import ids

ROOT = Path(__file__).resolve().parent.parent


# ---------------- health / meta / errors
def test_health(client):
    j = client.get("/api/health").json()
    assert j["status"] == "ok" and j["catalog"]["products"] == 20 and j["catalog"]["specifications"] == 486


def test_meta_filters(client):
    j = client.get("/api/meta/filters").json()
    assert "system" in j["categories"] and "poe" in j["features"] and "AI_TOPS" in j["ai_metrics"]


def test_openapi_documented(client):
    j = client.get("/openapi.json").json()
    assert {"/api/products", "/api/compare", "/api/recommend", "/api/search"} <= set(j["paths"])


# ---------------- products
def test_list_all_and_pagination(client):
    j = client.get("/api/products", params={"limit": 5}).json()
    assert j["total"] == 20 and len(j["items"]) == 5
    j2 = client.get("/api/products", params={"limit": 5, "offset": 5}).json()
    assert not set(ids(j)) & set(ids(j2))


def test_product_detail_every_spec_traceable(client, catalog):
    j = client.get("/api/products/NVIDIA_Jetson_Orin_NX_16GB").json()
    assert j["name"] == "Jetson Orin NX 16GB" and j["category"] == "module"
    assert len(j["specs"]) == 20
    for s in j["specs"]:
        assert s["source"]["datasheet"] == "NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf"
        assert s["source"]["page"] == 1 and s["source"]["attribute"] == s["attribute"] and s["source"]["value"] == s["value"]
    assert j["summary"]["source"]["page"] == 1


def test_original_units_and_modes_preserved(client):
    j = client.get("/api/products/NVIDIA_Jetson_Orin_NX_16GB").json()
    by = {s["attribute"]: s["value"] for s in j["specs"]}
    assert by["Power Envelope"] == "10–25 W" and by["Power Envelope, Super mode"] == "10–40 W"
    assert by["Max AI Performance (TOPS)"] == "100 TOPS" and by["Max AI Performance, Super mode (TOPS)"] == "157 TOPS"


def test_invalid_product_404(client):
    r = client.get("/api/products/nope")
    assert r.status_code == 404 and r.json()["error"]["code"] == "PRODUCT_NOT_FOUND"


def test_missing_values_not_invented(client):
    j = client.get("/api/products/NVIDIA_Jetson_AGX_Orin_64GB").json()
    assert not any("price" in s["attribute"].lower() for s in j["specs"])
    assert j["manufacturer"] is None  # not stated in datasheet table -> null, not guessed


# ---------------- filtering
def test_filter_category_module(client):
    j = client.get("/api/products", params={"category": "module", "limit": 100}).json()
    assert j["total"] == 12 and all(i["category"] == "module" for i in j["items"])


def test_filter_multiple_categories(client):
    j = client.get("/api/products", params=[("category", "module"), ("category", "system")]).json()
    assert {i["category"] for i in j["items"]} == {"module", "system"}


def test_filter_ram(client):
    j = client.get("/api/products", params={"min_ram_gb": 64, "category": "module"}).json()
    assert set(ids(j)) == {"NVIDIA_Jetson_AGX_Orin_64GB", "NVIDIA_Jetson_AGX_Orin_Industrial",
                           "NVIDIA_Jetson_AGX_Thor_T5000", "NVIDIA_Jetson_T4000", "NVIDIA_IGX_T5000"}


def test_filter_power_uses_mode(client):
    # AGX Orin 32GB: 15-40 W base, 15-60 W Super.
    base = ids(client.get("/api/products", params={"max_power_w": 40, "mode": "base", "category": "module"}).json())
    sup = ids(client.get("/api/products", params={"max_power_w": 40, "mode": "super", "category": "module"}).json())
    assert "NVIDIA_Jetson_AGX_Orin_32GB" in base and "NVIDIA_Jetson_AGX_Orin_32GB" not in sup


def test_filter_temperature_below_minus_20(client):
    j = client.get("/api/products", params={"min_temp_c_lt": -20}).json()
    assert set(ids(j)) == {"Aetina_AIB_MN33_S1", "AI_Blox_Blox_MX1010_1", "Neousys_NRU_120S"}
    # conditional operating range is surfaced
    assert any("conditional" in c for r in j["criteria"]["Aetina_AIB_MN33_S1"] for c in r["caveats"])
    # every NVIDIA module is UNVERIFIED (no operating temperature in datasheet), not silently dropped/accepted
    assert "NVIDIA_Jetson_AGX_Orin_Industrial" in {u["product_id"] for u in j["unverified"]}
    # strictly below: -20 itself must not qualify
    assert "Vecow_EAC_2100" not in ids(j) and "Seeed_Studio_reComputer_Industrial_J2012" not in ids(j)
    j2 = client.get("/api/products", params={"min_temp_c_lte": -20}).json()
    assert "Vecow_EAC_2100" in ids(j2)


def test_include_unverified(client):
    j = client.get("/api/products", params={"min_temp_c_lt": -20, "include_unverified": True}).json()
    assert j["total"] > 3 and j["unverified"] == []


def test_filter_features_and_gmsl(client):
    j = client.get("/api/products", params=[("features", "poe"), ("features", "can_bus")]).json()
    assert set(ids(j)) == {"AI_Blox_Blox_MX1010_1", "Aetina_AIB_MN33_S1", "Neousys_NRU_120S",
                           "Seeed_Studio_reComputer_Industrial_J2012", "Vecow_EAC_2100"}
    j = client.get("/api/products", params={"min_gmsl_inputs": 4}).json()
    assert ids(j) == ["Vecow_EAC_2100"]
    assert len(j["unverified"]) == 19  # absence of a GMSL row is never read as "0 inputs"


def test_filter_cellular_and_platform(client):
    five_g = client.get("/api/products", params={"cellular": "5G"}).json()
    assert set(ids(five_g)) == {"Aetina_AIB_MN33_S1", "Seeed_Studio_reComputer_Industrial_J2012", "Vecow_EAC_2100"}
    j = client.get("/api/products", params={"platform": "IGX"}).json()
    assert set(ids(j)) == {"NVIDIA_IGX_Orin_700", "NVIDIA_IGX_T5000", "NVIDIA_IGX_Thor_Developer_Kit_Mini"}


def test_ai_metrics_not_interchangeable(client):
    # FP4 filter must only consider FP4 figures; Orin modules (TOPS only) are UNVERIFIED, never matched/unmet by TOPS
    j = client.get("/api/products", params={"ai_metric": "FP4_TFLOPS", "min_ai_performance": 1000}).json()
    assert set(ids(j)) == {"NVIDIA_IGX_T5000", "NVIDIA_IGX_Thor_Developer_Kit_Mini",
                           "NVIDIA_Jetson_AGX_Thor_T5000", "NVIDIA_Jetson_T4000"}
    assert "NVIDIA_Jetson_AGX_Orin_64GB" in {u["product_id"] for u in j["unverified"]}
    t = client.get("/api/products", params={"ai_metric": "AI_TOPS", "min_ai_performance": 1000}).json()
    assert set(ids(t)) == {"NVIDIA_IGX_Orin_700", "NVIDIA_Jetson_AGX_Thor_T5000"}  # IGX T5000 has no TOPS figure
    assert "NVIDIA_IGX_T5000" in {u["product_id"] for u in t["unverified"]}


def test_ai_basis_requirement_is_enforced(client):
    j = client.get("/api/products", params={"ai_metric": "AI_TOPS", "min_ai_performance": 200,
                                            "ai_precision": "INT8", "ai_sparsity": "sparse", "category": "module"}).json()
    assert "NVIDIA_Jetson_AGX_Orin_64GB" in ids(j)  # INT8 sparse stated in summary
    assert "NVIDIA_Jetson_AGX_Thor_T5000" not in ids(j)  # TOPS basis not stated -> unverified
    assert "NVIDIA_Jetson_AGX_Thor_T5000" in {u["product_id"] for u in j["unverified"]}


def test_super_mode_row_is_separate(client):
    j = client.get("/api/products", params={"ai_metric": "AI_TOPS", "min_ai_performance": 150, "mode": "super",
                                            "category": "module"}).json()
    assert "NVIDIA_Jetson_Orin_NX_16GB" in ids(j)  # 157 only in Super mode
    j = client.get("/api/products", params={"ai_metric": "AI_TOPS", "min_ai_performance": 150, "mode": "base",
                                            "category": "module", "limit": 100}).json()
    assert "NVIDIA_Jetson_Orin_NX_16GB" not in ids(j)


def test_sort_by_ai_tops_missing_last(client):
    j = client.get("/api/products", params={"sort": "ai_tops", "order": "desc", "category": "module", "limit": 100}).json()
    order = ids(j)
    assert order[0] == "NVIDIA_Jetson_AGX_Thor_T5000" and order[1] == "NVIDIA_Jetson_T4000"
    assert order[-1] in {"NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2", "NVIDIA_IGX_T5000"}
    # full monotonic check, both directions; products without the figure always trail
    import re
    top = lambda i: max((float(re.sub(r"[^\d.]", "", f["value"])) for f in next(x for x in j["items"] if x["product_id"] == i)["figures"] if f["metric"] == "AI_TOPS"), default=None)
    have = [top(i) for i in order if top(i) is not None]
    assert have == sorted(have, reverse=True) and all(top(i) is None for i in order[len(have):])
    asc = client.get("/api/products", params={"sort": "ai_tops", "order": "asc", "category": "module", "limit": 100}).json()
    vals = [top(i) for i in ids(asc) if top(i) is not None]
    assert vals == sorted(vals)


@pytest.mark.parametrize("params,code", [
    ({"price_max": 100}, "UNSUPPORTED_FILTER"),
    ({"min_ai_performance": 10}, "INVALID_REQUEST"),
    ({"category": "toaster"}, "INVALID_REQUEST"),
    ({"features": "teleport"}, "INVALID_REQUEST"),
    ({"min_ram_gb": 10, "max_ram_gb": 5}, "INVALID_REQUEST"),
    ({"limit": 0}, "INVALID_REQUEST"),
    ({"ai_precision": "INT8"}, "INVALID_REQUEST"),
])
def test_invalid_filters_rejected(client, params, code):
    r = client.get("/api/products", params=params)
    assert r.status_code == 422 and r.json()["error"]["code"] == code


# ---------------- sources
def test_sources_cover_every_spec(client):
    j = client.get("/api/products/Vecow_EAC_2100/sources").json()
    d = client.get("/api/products/Vecow_EAC_2100").json()
    assert j["count"] == len(d["specs"]) + 1  # + datasheet summary
    assert {s["page"] for s in j["sources"]} == {1, 2}
    assert all(s["datasheet"] == "Vecow_EAC_2100_datasheet.pdf" and s["attribute"] for s in j["sources"])


def test_sources_attribute_lookup(client):
    j = client.get("/api/products/Vecow_EAC_2100/sources", params={"attribute": "gmsl camera inputs"}).json()
    assert j["count"] == 1 and j["sources"][0]["value"] == "4"
    r = client.get("/api/products/Vecow_EAC_2100/sources", params={"attribute": "Price"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "ATTRIBUTE_NOT_FOUND"


def test_spec_endpoint(client):
    spec = client.get("/api/products/Vecow_EAC_2100").json()["specs"][0]
    j = client.get(f"/api/specs/{spec['spec_id']}").json()
    assert j == spec
    assert client.get("/api/specs/S9999").status_code == 404


def test_datasheet_download(client, catalog):
    p = ROOT / "datasheets" / "Vecow_EAC_2100_datasheet.pdf"
    if not p.exists():
        pytest.skip("datasheet PDFs are not committed")
    r = client.get("/api/datasheets/Vecow_EAC_2100")
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content[:4] == b"%PDF"
    for evil in ("..%2F..%2Fetc%2Fpasswd", "%2e%2e%2fsecret", "Vecow_EAC_2100%00"):
        r = client.get(f"/api/datasheets/{evil}")
        assert r.status_code == 404 and r.json()["error"]["code"] in {"PRODUCT_NOT_FOUND", "HTTP_ERROR"}   # only catalog ids can ever resolve to a file
    assert client.get("/api/datasheets/ghost").status_code == 404


def test_flags(client):
    all_ = client.get("/api/flags").json()
    assert len(all_) == 40
    c = client.get("/api/flags", params={"severity": "conflict"}).json()
    assert len(c) == 1 and c[0]["kind"] == "SYSTEM_VS_MODULE_VALUE" and c[0]["product_id"] == "Neousys_NRU_120S"
    assert client.get("/api/flags", params={"product_id": "x"}).status_code == 404
    assert client.get("/api/flags", params={"severity": "bad"}).status_code == 422


# ---------------- search
def test_search_name_and_spec(client):
    j = client.get("/api/search", params={"q": "orin nx"}).json()
    assert j["hits"][0]["product"]["product_id"] == "NVIDIA_Jetson_Orin_NX_16GB"
    j = client.get("/api/search", params={"q": "vecow"}).json()
    assert j["hits"][0]["product"]["product_id"] == "Vecow_EAC_2100" and "manufacturer" in j["hits"][0]["matched_fields"]
    j = client.get("/api/search", params={"q": "gmsl"}).json()
    assert j["hits"][0]["product"]["product_id"] == "Vecow_EAC_2100"
    assert all(m["source"]["page"] >= 1 for h in j["hits"] for m in h["matches"])


def test_search_platform_and_spacing(client):
    assert {h["product"]["product_id"] for h in client.get("/api/search", params={"q": "igx"}).json()["hits"]} >= {"NVIDIA_IGX_Orin_700"}
    assert client.get("/api/search", params={"q": "16gb orin"}).json()["total"] >= 1  # '16GB' ~ '16 GB'


def test_search_no_results_and_validation(client):
    assert client.get("/api/search", params={"q": "zzzzqqq"}).json() == {"query": "zzzzqqq", "total": 0, "hits": []}
    assert client.get("/api/search", params={"q": ""}).status_code == 422
    assert client.get("/api/search").status_code == 422


def test_products_text_filter(client):
    j = client.get("/api/products", params={"q": "thor", "category": "module"}).json()
    assert ids(j) == ["NVIDIA_IGX_T5000", "NVIDIA_Jetson_AGX_Thor_T5000", "NVIDIA_Jetson_T4000"]


# ---------------- compare
def test_compare_orin_nx_vs_agx_orin_64(client):
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"]}).json()
    rows = {r["attribute"]: r for r in j["rows"]}
    mem = rows["Memory"]
    assert [c["value"] for c in mem["cells"]] == ["16 GB", "64 GB"] and mem["differs"]
    assert mem["highest_product_ids"] == ["NVIDIA_Jetson_AGX_Orin_64GB"]
    # Super-mode attributes exist only for the NX; the other cell is null, never assumed
    sup = rows["Max AI Performance, Super mode (TOPS)"]
    assert sup["cells"][0]["value"] == "157 TOPS" and sup["cells"][1]["value"] is None and not sup["cells"][1]["present"]
    # AI TOPS rows: NX base basis unstated, so not directly comparable
    ai = rows["Max AI Performance (TOPS)"]
    assert ai["directly_comparable"] is False and "not stated" in ai["comparability_note"]
    assert all(c["source"]["page"] == 1 for r in j["rows"] for c in r["cells"] if c["present"])
    assert not any("category" in w for w in j["warnings"])


def test_compare_mixed_categories_warns(client):
    j = client.get("/api/compare", params={"ids": "NVIDIA_Jetson_Xavier_NX_16GB,Seeed_Studio_reComputer_Industrial_J2012"}).json()
    assert any("different categories" in w for w in j["warnings"])


def test_compare_system_vs_module_conflict_surfaced(client):
    j = client.post("/api/compare", json={"product_ids": ["Neousys_NRU_120S", "NVIDIA_Jetson_AGX_Xavier_32GB"]}).json()
    assert any(f["kind"] == "SYSTEM_VS_MODULE_VALUE" for f in j["flags"])
    ai = next(r for r in j["rows"] if r["attribute"] == "Max AI Performance (TOPS)")
    assert ai["directly_comparable"] is False


def test_compare_metric_availability_warning(client):
    j = client.get("/api/compare", params={"ids": "NVIDIA_IGX_T5000,NVIDIA_Jetson_AGX_Orin_64GB"}).json()
    assert any("FP4 TFLOPS" in w and "never converted" in w for w in j["warnings"])


def test_compare_differences_only_and_attribute_filter(client):
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"],
                                          "differences_only": True}).json()
    assert j["rows"] and all(r["differs"] for r in j["rows"])
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"],
                                          "attributes": ["memory"]}).json()
    assert [r["attribute"] for r in j["rows"]] == ["Memory"]


@pytest.mark.parametrize("body,status,code", [
    ({"product_ids": ["NVIDIA_Jetson_Nano"]}, 422, "INVALID_REQUEST"),
    ({"product_ids": ["NVIDIA_Jetson_Nano", "ghost"]}, 404, "PRODUCT_NOT_FOUND"),
    ({"product_ids": ["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_Nano"]}, 422, "DUPLICATE_PRODUCT_IDS"),
    ({"product_ids": [f"x{i}" for i in range(7)]}, 422, "INVALID_REQUEST"),
])
def test_compare_errors(client, body, status, code):
    r = client.post("/api/compare", json=body)
    assert r.status_code == status and r.json()["error"]["code"] == code


def test_compare_get_validation(client):
    assert client.get("/api/compare", params={"ids": "only_one"}).status_code == 422


# ---------------- recommend
def test_recommend_four_gmsl_system(client):
    j = client.post("/api/recommend", json={"requirements": {"category": ["system"], "min_gmsl_inputs": 4}}).json()
    top = j["recommendations"][0]
    assert top["product"]["product_id"] == "Vecow_EAC_2100" and top["fit"] == "FULL_MATCH"
    assert [c["requirement"] for c in top["met"]] == ["category", "min_gmsl_inputs"]
    assert top["met"][1]["evidence"][0]["source"]["datasheet"] == "Vecow_EAC_2100_datasheet.pdf"
    rest = j["recommendations"][1:]
    assert rest and all(r["fit"] == "MATCH_PENDING_VERIFICATION" and r["unverified"] for r in rest)
    assert all(r["product"]["category"] == "system" for r in j["recommendations"])  # modules never mixed in


def test_recommend_explains_not_met(client):
    j = client.post("/api/recommend", json={"requirements": {"category": ["module"], "min_ram_gb": 32, "max_power_w": 30},
                                            "limit": 20}).json()
    partial = [r for r in j["recommendations"] if r["fit"] == "PARTIAL_MATCH"]
    assert partial and all(r["not_met"] and "Not met" in r["explanation"] for r in partial)
    full = [r for r in j["recommendations"] if r["fit"] == "FULL_MATCH"]
    assert {r["product"]["product_id"] for r in full} >= {"NVIDIA_Jetson_AGX_Xavier_32GB"}
    order = [r["fit"] for r in j["recommendations"]]
    assert order == sorted(order, key=lambda f: ["FULL_MATCH", "MATCH_PENDING_VERIFICATION", "PARTIAL_MATCH"].index(f))


def test_recommend_partial_toggle(client):
    body = {"requirements": {"category": ["module"], "min_ram_gb": 100}, "limit": 20, "include_partial": False}
    j = client.post("/api/recommend", json=body).json()
    assert {r["product"]["product_id"] for r in j["recommendations"]} == {"NVIDIA_Jetson_AGX_Thor_T5000", "NVIDIA_IGX_T5000"}


def test_recommend_caveats_for_unstated_basis(client):
    j = client.post("/api/recommend", json={"requirements": {"category": ["module"], "ai_metric": "AI_TOPS",
                                                              "min_ai_performance": 1000}}).json()
    top = j["recommendations"][0]
    assert top["product"]["product_id"] == "NVIDIA_Jetson_AGX_Thor_T5000"
    assert any("not stated" in c for c in top["caveats"])


@pytest.mark.parametrize("body,status", [
    ({"requirements": {}}, 422),
    ({"requirements": {"unknown_req": 1}}, 422),
    ({"requirements": {"min_ai_performance": 5}}, 422),
    ({}, 422),
])
def test_recommend_validation(client, body, status):
    assert client.post("/api/recommend", json=body).status_code == status


def test_products_relevance_sort(client):
    j = client.get("/api/products", params={"q": "orin nx", "sort": "relevance"}).json()
    assert ids(j)[0] == "NVIDIA_Jetson_Orin_NX_16GB"           # name match outranks products that merely mention it
    assert "Aetina_AIB_MN33_S1" in ids(j)                        # ...but those are still returned
    j = client.get("/api/products", params={"sort": "relevance"}).json()  # no q: stable name order
    assert ids(j) == sorted(ids(j), key=lambda i: next(x["name"].lower() for x in j["items"] if x["product_id"] == i))


def test_compare_highest_marker_is_metric_aware(client):
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"]}).json()
    rows = {r["attribute"]: r for r in j["rows"]}
    assert rows["Memory"]["higher_is_better"] and rows["Memory"]["highest_product_ids"] == ["NVIDIA_Jetson_AGX_Orin_64GB"]
    # higher power consumption is NOT "better": differs, but no highest marker
    p = rows["Power Envelope"]
    assert p["differs"] and p["higher_is_better"] is False and p["highest_product_ids"] == []
    j = client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2"]}).json()
    for r in j["rows"]:
        if r["attribute"].startswith(("Module Max", "Power", "Max Operating")):
            assert r["highest_product_ids"] == []
