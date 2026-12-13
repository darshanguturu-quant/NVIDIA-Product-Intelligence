"""Query classification and the deterministic routes that need no model call."""
from __future__ import annotations

import re

from app.schemas.assistant import Clarification, ClarificationOption
from app.services.assistant.tools import Evidence
from app.services.catalog import Catalog
from app.services.compatibility import VERDICT_TEXT, module_pair, systems_for
from app.services.assistant.resolve import _norm
from app.services.mentions import find_mention_spans, find_mentions, wrong_variant
from app.services.retrieval.index import SearchIndex

_COMPAT = re.compile(r"\bcompatib\w*|\b(?:built|based) on\b|\bfits? (?:in|into|with)\b|\bworks? with (?:the )?(?:jetson|igx)\b|"
                     r"\bwhich (?:systems?|carriers?|kits?) (?:use|support)\b", re.I)


def classify(message: str) -> str:
    return "compatibility" if _COMPAT.search(message) else "catalog"


def compatibility_evidence(catalog: Catalog, message: str) -> Evidence | None:
    """None when no catalog product is named, so the normal pipeline handles the question."""
    mentions = find_mentions(catalog, message)
    if not mentions:
        return None
    ev = Evidence("compatibility")
    hay = _norm(message)
    for phrase, cands in find_mention_spans(catalog, message):       # "Orin NX 8GB" must not be answered as 16GB
        other = wrong_variant(hay.partition(phrase)[2], cands)
        if other:
            ev.clarification = Clarification(question=f"'{phrase} {other[1].upper()}' is not in the catalog. Did you mean {cands[0].name}?",
                                             options=[ClarificationOption(product_id=c.product_id, name=c.name) for c in cands[:6]])
            ev.direct_reply = ev.clarification.question
            return ev
    for cands in mentions:
        if len(cands) > 1:
            ev.clarification = Clarification(question="That name matches several catalog products. Which one do you mean?",
                                             options=[ClarificationOption(product_id=c.product_id, name=c.name) for c in cands[:6]])
            ev.direct_reply = ev.clarification.question
            return ev
    prods = [c[0] for c in mentions]
    if len(prods) >= 2:
        pairs = [(prods[1], module_pair(prods[0], prods[1]))]
        ev.add_product(prods[0])
        ev.headline = pairs[0][1].summary
    elif prods[0].category == "module":
        pairs = systems_for(catalog, prods[0])
        ev.add_product(prods[0])
        listed = [p.name for p, r in pairs if r.verdict == "LISTED"]
        family = [p.name for p, r in pairs if r.verdict == "SAME_FAMILY_UNCONFIRMED"]
        ev.headline = ((f"Listed for {prods[0].name}: {', '.join(listed)}. " if listed else
                        f"No system datasheet in the catalog lists {prods[0].name} explicitly. ")
                       + (f"Same family, exact module not confirmed: {', '.join(family)}." if family else "")).strip()
    else:
        p = prods[0]
        specs = [s for a in ("Compute Modules", "Compute Module Families") for s in p.all(a) if s.value]
        ev.add_product(p)
        for s in specs:
            ev.fact(s, p)
        ev.headline = (f"{p.name}: " + "; ".join(f"{s.attribute} = {s.value}" for s in specs) + "." if specs
                       else f"The catalog states no compute module for {p.name}.")
        pairs = []
    for other, r in pairs:
        ev.add_product(other)
        for p, s in r.evidence:
            ev.fact(s, p, VERDICT_TEXT[r.verdict])
    ev.limit("Compatibility here means what the datasheets state. It does not verify carrier pinout, thermal design, "
             "power delivery or software support; confirm those with the vendor.")
    return ev


def retrieval_evidence(index: SearchIndex, message: str, intent: str) -> Evidence | None:
    """When no structured requirement could be extracted, show what retrieval finds - clearly not a recommendation."""
    hits = index.search(message, limit=3)
    if not hits:
        return None
    ev = Evidence(intent)
    for h in hits:
        p = index.catalog.products[h.product_id]
        ev.add_product(p)
        ev.statuses[p.name] = "UNVERIFIED"
        for s in h.specs or ([p.summary] if p.summary else []):
            ev.fact(s, p)
    ev.headline = "Closest catalog matches for your description: " + ", ".join(p.name for p in ev.products) + "."
    ev.limit("These are search matches, not confirmed recommendations. State measurable requirements "
             "(memory, power, temperature, interfaces) to have each product checked.")
    return ev
