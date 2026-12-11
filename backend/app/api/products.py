from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse

from app.api.deps import get_catalog, require_product
from app.core.config import get_settings
from app.core.errors import ApiError
from app.models.domain import Product
from app.schemas.common import FlagOut, SpecOut
from app.schemas.query import ProductQuery
from app.schemas.results import ProductDetail, ProductList, SourcesResponse, UnverifiedItem
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.criteria import POWER_ATTRS, evaluate
from app.services.parsing import parse_quantity
from app.services.search import search_product, tokenize

router = APIRouter(tags=["products"])


def _sort_value(p: Product, key: str) -> float | None:
    metric = {"ai_tops": "AI_TOPS", "fp4_tflops": "FP4_TFLOPS", "fp32_tflops": "FP32_TFLOPS"}.get(key)
    if metric:
        nums = [f.number for f in p.figures if f.metric == metric]
        return max(nums) if nums else None
    if key == "ram_gb":
        q = parse_quantity(p.value("Memory"))
        return q.high if q and q.unit == "GB" else None
    if key == "power_w":
        qs = [parse_quantity(s.value) for a in POWER_ATTRS for s in p.all(a)]
        qs = [q.high for q in qs if q and q.unit == "W"]
        return max(qs) if qs else None
    return None


@router.get("/products", response_model=ProductList, summary="List / filter / sort products")
def list_products(query: Annotated[ProductQuery, Query()], catalog: Catalog = Depends(get_catalog)):
    """Filter by category, platform, AI performance (metric-aware), RAM, power, operating temperature,
    connectivity and more. Products are only returned when every requirement is MET; products the catalog
    cannot verify are listed in `unverified` (or returned when `include_unverified=true`)."""
    tokens = tokenize(query.q) if query.q else []
    has_criteria = bool(query.active().keys() - {"q"})
    items: list[Product] = []
    unverified: list[UnverifiedItem] = []
    crit: dict = {}
    for p in catalog.products.values():
        if tokens and search_product(p, tokens) is None:
            continue
        if has_criteria:
            res = evaluate(p, query)
            if any(r.status == "NOT_MET" for r in res):
                continue
            un = [r for r in res if r.status == "UNVERIFIED"]
            if un and not query.include_unverified:
                unverified.append(UnverifiedItem(product_id=p.product_id, name=p.name,
                                                 requirements=[r.label for r in un]))
                continue
            crit[p.product_id] = [pr.criterion_out(r) for r in res]
        items.append(p)
    if query.sort == "name":
        items.sort(key=lambda p: p.name.lower(), reverse=query.order == "desc")
    else:
        have = [(p, _sort_value(p, query.sort)) for p in items]
        known = sorted([t for t in have if t[1] is not None], key=lambda t: t[1], reverse=query.order == "desc")
        items = [t[0] for t in known] + [t[0] for t in have if t[1] is None]  # missing values always last
    page = items[query.offset: query.offset + query.limit]
    return ProductList(total=len(items), limit=query.limit, offset=query.offset,
                       items=[pr.summary(p) for p in page], unverified=unverified,
                       criteria={p.product_id: crit[p.product_id] for p in page if p.product_id in crit})


@router.get("/products/{product_id}", response_model=ProductDetail, summary="Full product detail")
def get_product(product_id: str, catalog: Catalog = Depends(get_catalog)):
    return pr.detail(require_product(catalog, product_id))


@router.get("/products/{product_id}/sources", response_model=SourcesResponse,
            summary="Datasheet source (file, page, attribute, value) for every specification")
def product_sources(product_id: str, attribute: str | None = None, catalog: Catalog = Depends(get_catalog)):
    p = require_product(catalog, product_id)
    specs = ([p.summary] if p.summary else []) + p.specs
    if attribute:
        specs = [s for s in specs if s.attribute.lower() == attribute.lower()]
        if not specs:
            raise ApiError(404, "ATTRIBUTE_NOT_FOUND", f"'{attribute}' is not in the catalog for {p.name}.",
                           {"available": sorted({s.attribute for s in p.specs})})
    return SourcesResponse(product_id=p.product_id, datasheet=p.source_pdf, count=len(specs),
                           sources=[pr.source_ref(s) for s in specs])


@router.get("/specs/{spec_id}", response_model=SpecOut, summary="One specification with its source")
def get_spec(spec_id: str, catalog: Catalog = Depends(get_catalog)):
    s = catalog.specs.get(spec_id)
    if not s:
        raise ApiError(404, "SPEC_NOT_FOUND", f"No specification with id '{spec_id}'.")
    return pr.spec_out(s)


@router.get("/datasheets/{product_id}", summary="Original datasheet PDF (open with #page=N)",
            response_class=FileResponse)
def get_datasheet(product_id: str, catalog: Catalog = Depends(get_catalog)):
    p = require_product(catalog, product_id)
    path = get_settings().datasheet_folder / p.source_pdf
    if not path.is_file():
        raise ApiError(404, "DATASHEET_FILE_MISSING", f"Datasheet file '{p.source_pdf}' is not available on the server.")
    return FileResponse(path, media_type="application/pdf", filename=p.source_pdf, content_disposition_type="inline")


@router.get("/flags", response_model=list[FlagOut], summary="Conflicts / ambiguities found during ingestion")
def list_flags(product_id: str | None = None, severity: str | None = None, catalog: Catalog = Depends(get_catalog)):
    if product_id:
        require_product(catalog, product_id)
    if severity and severity.upper() not in {"CONFLICT", "AMBIGUOUS", "INFO"}:
        raise ApiError(422, "INVALID_SEVERITY", "severity must be CONFLICT, AMBIGUOUS or INFO")
    return [pr.flag_out(f) for f in catalog.flags.values()
            if (not product_id or f.product_id == product_id) and (not severity or f.severity == severity.upper())]
