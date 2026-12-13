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


def find_mentions(catalog: Catalog, text: str) -> list[list[Product]]:
    """Each element is the candidate set for one mention (len 1 = unambiguous), in order of appearance."""
    hay = f" {_norm(text)} "
    owners: dict[str, list[Product]] = {}
    for p in catalog.products.values():
        for ph in set(_phrases(p)):
            owners.setdefault(ph, []).append(p)
    out: list[tuple[int, list[Product]]] = []
    for ph in sorted(owners, key=len, reverse=True):
        m = re.search(rf"(?<![a-z0-9]){re.escape(ph)}(?![a-z0-9])", hay)
        if m:
            exact = [p for p in owners[ph] if _norm(p.name) == ph]
            out.append((m.start(), exact or owners[ph]))
            hay = hay[:m.start()] + "#" * len(ph) + hay[m.end():]
    return [c for _, c in sorted(out, key=lambda t: t[0])]
