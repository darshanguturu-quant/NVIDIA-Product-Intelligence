"""Keyword search over names, manufacturer, platform, family and every specification (no LLM)."""
from __future__ import annotations

from app.models.domain import Product, Spec
from app.services.parsing import norm_text, squash

FIELD_WEIGHTS = {"name": 10, "manufacturer": 6, "platform": 4, "family": 4, "product_line": 4,
                 "attribute": 2, "value": 2, "summary": 1}


def _hit(token: str, text: str | None) -> bool:
    if not text:
        return False
    return token in norm_text(text) or squash(token) in squash(text)


def search_product(p: Product, tokens: list[str]) -> tuple[float, list[Spec], list[str]] | None:
    """AND semantics across tokens; returns (score, matching specs, matched fields) or None."""
    score = 0.0
    fields: set[str] = set()
    specs: list[Spec] = []
    top = {"name": p.name, "manufacturer": p.value("Manufacturer"), "platform": p.value("Compute Platforms"),
           "family": p.value("Compute Module Families"), "product_line": p.value("Product Line")}
    for t in tokens:
        best = 0.0
        for fld, text in top.items():
            if _hit(t, text):
                best = max(best, FIELD_WEIGHTS[fld])
                fields.add(fld)
        for s in p.specs:
            w = FIELD_WEIGHTS["attribute"] if _hit(t, s.attribute) else FIELD_WEIGHTS["value"] if _hit(t, s.value) else 0
            if w:
                best = max(best, w)
                fields.add("attribute" if w == FIELD_WEIGHTS["attribute"] else "value")
                if s not in specs:
                    specs.append(s)
        if p.summary and _hit(t, p.summary.value):
            best = max(best, FIELD_WEIGHTS["summary"])
            fields.add("summary")
            if p.summary not in specs:
                specs.append(p.summary)
        if best == 0:
            return None
        score += best
    return score, specs, sorted(fields)


def tokenize(q: str) -> list[str]:
    return [t for t in norm_text(q).split(" ") if t and squash(t)]   # punctuation-only tokens ("-", "/") would match everything
