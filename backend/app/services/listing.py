"""Product filtering/sorting shared by GET /api/products and the assistant."""
from __future__ import annotations

from app.models.domain import Product
from app.schemas.query import ProductQuery, QuerySpec
from app.schemas.results import ProductList, UnverifiedItem
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.criteria import POWER_ATTRS, evaluate
from app.services.parsing import parse_quantity
from app.services.search import search_product, tokenize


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


def run_query(catalog: Catalog, query: ProductQuery) -> ProductList:
    """Filter by category, platform, AI performance (metric-aware), RAM, power, operating temperature,
    connectivity and more. Products are only returned when every requirement is MET; products the catalog
    cannot verify are listed in `unverified` (or returned when `include_unverified=true`)."""
    tokens = tokenize(query.q) if query.q else []
    # criteria = only the QuerySpec filter fields (sort/order/limit/offset/include_unverified/q are not requirements)
    has_criteria = bool(QuerySpec.model_validate({k: v for k, v in query.model_dump(exclude_none=True).items() if k in QuerySpec.model_fields}).active())
    items: list[Product] = []
    scores: dict[str, float] = {}
    unverified: list[UnverifiedItem] = []
    crit: dict = {}
    for p in catalog.products.values():
        if tokens:
            hit = search_product(p, tokens)
            if hit is None:
                continue
            scores[p.product_id] = hit[0]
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
    if query.sort == "relevance":  # text-search score (falls back to name order when there is no q)
        items.sort(key=lambda p: (-scores.get(p.product_id, 0), p.name.lower()))
    elif query.sort == "name":
        items.sort(key=lambda p: p.name.lower(), reverse=query.order == "desc")
    else:
        have = [(p, _sort_value(p, query.sort)) for p in items]
        known = sorted([t for t in have if t[1] is not None], key=lambda t: t[1], reverse=query.order == "desc")
        items = [t[0] for t in known] + [t[0] for t in have if t[1] is None]  # missing values always last
    page = items[query.offset: query.offset + query.limit]
    return ProductList(total=len(items), limit=query.limit, offset=query.offset,
                       items=[pr.summary(p) for p in page], unverified=unverified,
                       criteria={p.product_id: crit[p.product_id] for p in page if p.product_id in crit})
