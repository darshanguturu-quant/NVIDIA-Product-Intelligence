"""Context for follow-up questions, and suggested next questions. Deterministic."""
from __future__ import annotations

import re

from app.models.domain import Product
from app.schemas.assistant import ChatRequest
from app.services.assistant.understand import Understanding
from app.services.catalog import Catalog
from app.services.mentions import find_mentions

_REFERS = re.compile(r"\b(it|its|that|this|those|these|them|they|both|the same|the first|the second)\b", re.I)


def with_context(catalog: Catalog, u: Understanding, req: ChatRequest) -> tuple[Understanding, str | None]:
    """If the question points back ("its power?") and the model named no product, take it from recent turns."""
    need = {"spec_lookup": 1, "product_info": 1, "compare": 2}.get(u.intent)
    if not need or len(u.product_names) >= need or not _REFERS.search(req.message):
        return u, None
    names = list(u.product_names)
    for turn in reversed(req.history[-6:]):
        if turn.role != "user":
            continue
        for cands in find_mentions(catalog, turn.content):
            if len(cands) == 1 and cands[0].name not in names:
                names.append(cands[0].name)
        if len(names) >= need:
            break
    if names == u.product_names:
        return u, None
    return u.model_copy(update={"product_names": names[:6]}), "context: " + ", ".join(names[:6])


def suggest(intent: str, products: list[Product]) -> list[str]:
    n = [p.name for p in products]
    if not n:
        return []
    out = []
    if len(n) >= 2 and intent != "compare":
        out.append(f"Compare {n[0]} and {n[1]}")
    if intent != "spec_lookup":
        out.append(f"What is the power envelope of {n[0]}?")
    if intent != "compatibility":
        kind = "systems" if products[0].category == "module" else "modules"
        out.append(f"Which {kind} are compatible with {n[0]}?")
    return out[:3]
