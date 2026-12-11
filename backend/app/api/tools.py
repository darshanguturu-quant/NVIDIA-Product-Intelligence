from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_catalog, require_product
from app.core.errors import ApiError
from app.schemas.query import FEATURES
from app.schemas.results import (CompareRequest, CompareResponse, RecommendRequest, RecommendResponse,
                                 SearchHit, SearchResponse)
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.compare import compare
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


def _run_compare(catalog: Catalog, ids: list[str], attributes, diff_only) -> CompareResponse:
    if len(set(ids)) != len(ids):
        raise ApiError(422, "DUPLICATE_PRODUCT_IDS", "Each product may appear only once in a comparison.")
    missing = [i for i in ids if i not in catalog.products]
    if missing:
        raise ApiError(404, "PRODUCT_NOT_FOUND", f"Unknown product id(s): {', '.join(missing)}.", {"unknown": missing})
    return compare(catalog, [catalog.products[i] for i in ids], attributes, diff_only)


@router.post("/compare", response_model=CompareResponse, tags=["compare"], summary="Compare 2-6 products")
def compare_post(body: CompareRequest, catalog: Catalog = Depends(get_catalog)):
    return _run_compare(catalog, body.product_ids, body.attributes, body.differences_only)


@router.get("/compare", response_model=CompareResponse, tags=["compare"], summary="Compare via ?ids=a,b,c")
def compare_get(ids: str, differences_only: bool = False, catalog: Catalog = Depends(get_catalog)):
    lst = [i.strip() for i in ids.split(",") if i.strip()]
    if not 2 <= len(lst) <= 6:
        raise ApiError(422, "INVALID_COMPARISON", "Provide between 2 and 6 comma-separated product ids.")
    return _run_compare(catalog, lst, None, differences_only)


@router.post("/recommend", response_model=RecommendResponse, tags=["recommend"],
             summary="Recommend products for structured requirements")
def recommend_post(body: RecommendRequest, catalog: Catalog = Depends(get_catalog)):
    if not body.requirements.active():
        raise ApiError(422, "NO_REQUIREMENTS", "Provide at least one requirement.")
    return recommend(catalog, body.requirements, body.limit, body.include_partial)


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
def health(catalog: Catalog = Depends(get_catalog)):
    return {"status": "ok", "catalog": {"path": str(catalog.source), "products": len(catalog.products),
                                         "specifications": catalog.spec_count, "flags": len(catalog.flags)}}
