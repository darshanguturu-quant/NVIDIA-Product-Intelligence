"""Rank products against structured requirements using the shared criteria engine."""
from __future__ import annotations

from app.core.errors import ApiError
from app.models.domain import Product
from app.schemas.query import QuerySpec
from app.schemas.results import Recommendation, RecommendResponse
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.criteria import evaluate

FIT_ORDER = {"FULL_MATCH": 0, "MATCH_PENDING_VERIFICATION": 1, "PARTIAL_MATCH": 2}


def _explain(p: Product, fit: str, met, not_met, unver) -> str:
    parts = [f"{p.name} ({p.category.replace('_', ' ')}) meets {len(met)} of {len(met) + len(not_met) + len(unver)} requirements."]
    if met:
        parts.append("Confirmed: " + " ".join(f"{c.label} - {c.detail}" for c in met))
    if not_met:
        parts.append("Not met: " + " ".join(f"{c.label} - {c.detail}" for c in not_met))
    if unver:
        parts.append("Could not be verified from the catalog: " + " ".join(f"{c.label} - {c.detail}" for c in unver))
    return " ".join(parts)


def recommend(catalog: Catalog, q: QuerySpec, limit: int, include_partial: bool) -> RecommendResponse:
    recs = []
    for p in catalog.products.values():
        res = evaluate(p, q)
        met = [pr.criterion_out(r) for r in res if r.status == "MET"]
        nm = [pr.criterion_out(r) for r in res if r.status == "NOT_MET"]
        un = [pr.criterion_out(r) for r in res if r.status == "UNVERIFIED"]
        fit = "PARTIAL_MATCH" if nm else "MATCH_PENDING_VERIFICATION" if un else "FULL_MATCH"
        if fit == "PARTIAL_MATCH" and (not include_partial or not met):
            continue
        caveats = sorted({c for r in met for c in r.caveats})
        recs.append((FIT_ORDER[fit], len(nm), len(un), -len(met), p.name, p, fit, met, nm, un, caveats))
    recs.sort(key=lambda t: t[:5])
    out = [Recommendation(rank=i, product=pr.summary(t[5]), fit=t[6], met=t[7], not_met=t[8], unverified=t[9],
                          caveats=t[10], explanation=_explain(t[5], t[6], t[7], t[8], t[9]))
           for i, t in enumerate(recs[:limit], start=1)]
    first = next(iter(catalog.products.values()), None)
    labels = [r.label for r in evaluate(first, q)] if first else []
    if not labels:
        raise ApiError(422, "NO_REQUIREMENTS", "None of the given fields is a usable requirement (for example ai_metric alone, or mode, selects nothing).")
    notes = ["Specifications come only from the Excel catalog; precision/sparsity/mode distinctions are preserved "
             "and TOPS, FP4 TFLOPS and FP32 TFLOPS are never converted.",
             "UNVERIFIED means the catalog has no value to confirm the requirement - absence is not treated as 'No'."]
    return RecommendResponse(requirements_applied=labels, recommendations=out, evaluated=len(catalog.products), notes=notes)
