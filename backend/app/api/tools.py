from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import Principal, get_catalog, get_datasheet_dir, get_principal, get_tenant, require_product
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.query import FEATURES
from app.schemas.results import (CompareRequest, CompareResponse, CompatibilityRequest, CompatibilityResponse,
                                 HybridHit, HybridSearchRequest, HybridSearchResponse, ModulePairResponse, PassageOut,
                                 RecommendRequest, RecommendResponse, SearchHit, SearchResponse)
from app.services import analytics
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.compare import compare
from app.services.compatibility import module_pair, requirement_check
from app.services.criteria import evaluate
from app.services.retrieval.index import get_index
from app.services.recommend import recommend
from app.services.search import search_product, tokenize

router = APIRouter()


@router.get("/search", response_model=SearchResponse, tags=["search"],
            summary="Search by name, manufacturer, platform and specifications")
def search(q: Annotated[str, Query(min_length=1, max_length=200)], limit: Annotated[int, Query(ge=1, le=50)] = 20,
           catalog: Catalog = Depends(get_catalog)):
    tokens = tokenize(q)
    if not tokens:
        raise ApiError(422, "EMPTY_QUERY", "Search query is empty.")
    hits = []
    for p in catalog.products.values():
        r = search_product(p, tokens)
        if r:
            score, specs, fields = r
            hits.append(SearchHit(product=pr.summary(p), score=score, matched_fields=fields,
                                  matches=[pr.spec_out(s) for s in specs[:8]]))
    hits.sort(key=lambda h: (-h.score, h.product.name.lower()))
    return SearchResponse(query=q, total=len(hits), hits=hits[:limit])


@router.post("/search/hybrid", response_model=HybridSearchResponse, tags=["search"],
             summary="Keyword + semantic search over products and datasheet text, with structured filters")
def hybrid_search(body: HybridSearchRequest, catalog: Catalog = Depends(get_catalog),
                  datasheets=Depends(get_datasheet_dir), p_: Principal = Depends(get_principal)):
    index = get_index(catalog, datasheets, get_settings().embeddings)
    hits, excluded = [], 0
    for h in index.search(body.query, limit=max(len(catalog.products), 1)):
        p = catalog.products[h.product_id]
        unverified: list[str] = []
        if body.requirements and body.requirements.active():
            res = evaluate(p, body.requirements)
            if any(r.status == "NOT_MET" for r in res):
                excluded += 1
                continue
            unverified = [r.label for r in res if r.status == "UNVERIFIED"]
        hits.append(HybridHit(product=pr.summary(p), score=round(h.score, 5), matched_by=h.matched_by, unverified=unverified,
                              matches=[pr.spec_out(s) for s in h.specs],
                              passages=[PassageOut(datasheet=x.datasheet, page=x.page, text=x.text[:320]) for x in h.passages]))
    analytics.record(p_.org_id, "search", question=body.query, products=[x.product.product_id for x in hits[:3]])
    return HybridSearchResponse(query=body.query, mode=index.mode, hits=hits[:body.limit], excluded_by_requirements=excluded)


@router.post("/compatibility", response_model=CompatibilityResponse, tags=["compatibility"],
             summary="Check one product against deployment requirements")
def compatibility(body: CompatibilityRequest, catalog: Catalog = Depends(get_catalog)):
    if not body.requirements.active():
        raise ApiError(422, "NO_REQUIREMENTS", "Provide at least one requirement.")
    p = require_product(catalog, body.product_id)
    overall, res = requirement_check(p, body.requirements)
    return CompatibilityResponse(product_id=p.product_id, overall=overall, criteria=[pr.criterion_out(r) for r in res])


@router.get("/compatibility/modules", response_model=ModulePairResponse, tags=["compatibility"],
            summary="Does a system's datasheet list a module?")
def compatibility_modules(a: str, b: str, catalog: Catalog = Depends(get_catalog)):
    r = module_pair(require_product(catalog, a), require_product(catalog, b))
    return ModulePairResponse(verdict=r.verdict, summary=r.summary, evidence=[pr.spec_out(s) for _, s in r.evidence])


def _run_compare(catalog: Catalog, ids: list[str], attributes, diff_only) -> CompareResponse:
    if len(set(ids)) != len(ids):
        raise ApiError(422, "DUPLICATE_PRODUCT_IDS", "Each product may appear only once in a comparison.")
    missing = [i for i in ids if i not in catalog.products]
    if missing:
        raise ApiError(404, "PRODUCT_NOT_FOUND", f"Unknown product id(s): {', '.join(missing)}.", {"unknown": missing})
    return compare(catalog, [catalog.products[i] for i in ids], attributes, diff_only)


@router.post("/compare", response_model=CompareResponse, tags=["compare"], summary="Compare 2-6 products")
def compare_post(body: CompareRequest, catalog: Catalog = Depends(get_catalog), p: Principal = Depends(get_principal)):
    res = _run_compare(catalog, body.product_ids, body.attributes, body.differences_only)
    analytics.record(p.org_id, "compare", products=body.product_ids)
    return res


@router.get("/compare", response_model=CompareResponse, tags=["compare"], summary="Compare via ?ids=a,b,c")
def compare_get(ids: str, differences_only: bool = False, catalog: Catalog = Depends(get_catalog),
                p: Principal = Depends(get_principal)):
    lst = [i.strip() for i in ids.split(",") if i.strip()]
    if not 2 <= len(lst) <= 6:
        raise ApiError(422, "INVALID_COMPARISON", "Provide between 2 and 6 comma-separated product ids.")
    res = _run_compare(catalog, lst, None, differences_only)
    analytics.record(p.org_id, "compare", products=lst)
    return res


@router.post("/recommend", response_model=RecommendResponse, tags=["recommend"],
             summary="Recommend products for structured requirements")
def recommend_post(body: RecommendRequest, catalog: Catalog = Depends(get_catalog), p: Principal = Depends(get_principal)):
    if not body.requirements.active():
        raise ApiError(422, "NO_REQUIREMENTS", "Provide at least one requirement.")
    if not catalog.products:
        raise ApiError(409, "EMPTY_CATALOG", "Your organization has no published products yet.")
    res = recommend(catalog, body.requirements, body.limit, body.include_partial)
    analytics.record(p.org_id, "recommend", requirements=body.requirements.active(),
                     products=[r.product.product_id for r in res.recommendations if r.fit == "FULL_MATCH"][:5])
    return res


@router.get("/meta/filters", tags=["meta"], summary="Supported filters and valid values")
def filters_meta(catalog: Catalog = Depends(get_catalog)):
    vals = lambda a: sorted({s.value for p in catalog.products.values() for s in p.all(a) if s.value})
    return {
        "categories": ["module", "developer_kit", "board_kit", "system"],
        "platforms": vals("Compute Platforms"), "manufacturers": vals("Manufacturer"),
        "lifecycles": vals("Lifecycle Status"),
        "features": FEATURES, "cellular": vals("Cellular"),
        "ai_metrics": {"AI_TOPS": "Max AI Performance (TOPS)", "FP4_TFLOPS": "Max FP4 AI Performance (TFLOPS)",
                       "FP32_TFLOPS": "Max FP32 TFLOPS"},
        "modes": ["any", "base", "super"],
        "sort": ["name", "relevance", "ai_tops", "fp4_tflops", "fp32_tflops", "ram_gb", "power_w"],
        "notes": ["AI metrics are never converted between each other.",
                  "Operating-temperature filters use 'Min/Max Operating Temp (device)' only; NVIDIA module "
                  "TTP/junction limits are not operating ranges.",
                  "Manufacturer is listed only for third-party systems."],
    }


@router.get("/health", tags=["meta"], summary="Service and catalog status")
def health(request: Request):
    """Liveness is public; catalog counts are those of the caller's own organization."""
    try:
        catalog = get_tenant(request, get_principal(request)).catalog
    except ApiError:
        return {"status": "ok"}
    return {"status": "ok", "catalog": {"file": catalog.source.name, "products": len(catalog.products),
                                         "specifications": catalog.spec_count, "flags": len(catalog.flags)}}
