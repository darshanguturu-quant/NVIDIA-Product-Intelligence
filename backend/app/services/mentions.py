"""Find catalog products named inside free text, without an LLM."""
from __future__ import annotations

import re

from app.models.domain import Product
from app.services.assistant.resolve import _norm
from app.services.catalog import Catalog


def _phrases(p: Product) -> list[str]:
    toks = _norm(p.name).split()
    out = [" ".join(toks)]
    for i in range(1, len(toks) - 1):          # "agx orin 64gb" for "jetson agx orin 64gb"; never a lone trailing token
        out.append(" ".join(toks[i:]))
    for j in range(len(toks) - 1, 1, -1):      # "jetson agx orin" (no capacity) -> ambiguous across variants
        for i in range(0, j - 1):
            out.append(" ".join(toks[i:j]))
    return out


def find_mention_spans(catalog: Catalog, text: str) -> list[tuple[str, list[Product]]]:
    """(matched phrase, candidates) in order of appearance. One candidate means unambiguous."""
    hay = f" {_norm(text)} "
    owners: dict[str, list[Product]] = {}
    for p in catalog.products.values():
        for ph in set(_phrases(p)):
            owners.setdefault(ph, []).append(p)
    out: list[tuple[int, str, list[Product]]] = []
    for ph in sorted(owners, key=len, reverse=True):
        while m := re.search(rf"(?<![a-z0-9]){re.escape(ph)}(?![a-z0-9])", hay):
            exact = [p for p in owners[ph] if _norm(p.name) == ph]
            out.append((m.start(), ph, exact or owners[ph]))
            hay = hay[:m.start()] + "#" * len(ph) + hay[m.end():]
    return [(ph, c) for _, ph, c in sorted(out, key=lambda t: t[0])]


def find_mentions(catalog: Catalog, text: str) -> list[list[Product]]:
    """Each element is the candidate set for one mention, in order of appearance."""
    out: list[list[Product]] = []
    for _, candidates in find_mention_spans(catalog, text):
        if candidates not in out:
            out.append(candidates)
    return out


def wrong_variant(after: str, candidates: list[Product]) -> tuple[str, str] | None:
    """A capacity or variant written right after a name that the product doesn't have ("Orin NX 8GB" when only 16GB
    exists, "TX2 NX" when only TX2 exists) names a different product: never substitute it. Returns (text, variant)."""
    m = re.match(r"\s*(?:(\d+)\s*(gb|tb)\b(?!\s*(?:of\s+)?(?:memory|ram))|(nx|super|lite)\b)", after, re.I)
    if not m:
        return None
    variant = m[3] or f"{m[1]}{m[2]}"
    if any(variant.lower() in _norm(p.name).split() for p in candidates):
        return None
    return m[0], variant
