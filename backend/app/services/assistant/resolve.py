"""Map product mentions in natural language to catalog ids (the LLM never supplies ids)."""
from __future__ import annotations

import difflib
import re
from dataclasses import dataclass, field

from app.models.domain import Product
from app.services.catalog import Catalog


def _norm(s: str) -> str:
    s = s.lower().replace("–", "-")
    s = re.sub(r"(\d)\s+(gb|tb|w)\b", r"\1\2", s)
    return re.sub(r"[^a-z0-9.+]+", " ", s).strip()


def _tokens(s: str) -> set[str]:
    return {t for t in _norm(s).split() if t not in {"nvidia", "the"}}


@dataclass
class Resolution:
    resolved: list[Product] = field(default_factory=list)
    ambiguous: list[tuple[str, list[Product]]] = field(default_factory=list)
    unresolved: list[str] = field(default_factory=list)


def resolve_one(catalog: Catalog, mention: str) -> tuple[list[Product], bool]:
    """-> (candidates, exact). exact=True when one product clearly matches."""
    m = _norm(mention)
    if not m:
        return [], False
    prods = list(catalog.products.values())
    for p in prods:  # exact name / id
        if m in (_norm(p.name), _norm(p.product_id)):
            return [p], True
    mt = _tokens(mention)
    sub = [p for p in prods if mt and mt <= (_tokens(p.name) | _tokens(p.product_id))]
    if len(sub) == 1:
        return sub, True
    if len(sub) > 1:
        return sub, False  # ambiguous: ask the user rather than guess
    best = difflib.get_close_matches(m, [_norm(p.name) for p in prods], n=1, cutoff=0.82)
    if best:
        cand = next(p for p in prods if _norm(p.name) == best[0])
        digits = lambda t: {x for x in t.split() if any(c.isdigit() for c in x)}
        # Same spelling up to a typo -> accept. A DIFFERENT capacity/size ("Orin NX 8GB" vs "16GB") is a different product: suggest, never substitute.
        return [cand], digits(m) == digits(_norm(cand.name))
    return [], False


def resolve(catalog: Catalog, mentions: list[str]) -> Resolution:
    r = Resolution()
    seen: set[str] = set()
    for mention in mentions:
        cands, exact = resolve_one(catalog, mention)
        if exact:
            if cands[0].product_id not in seen:
                seen.add(cands[0].product_id)
                r.resolved.append(cands[0])
        elif cands:
            r.ambiguous.append((mention, cands))
        else:
            r.unresolved.append(mention)
    return r
