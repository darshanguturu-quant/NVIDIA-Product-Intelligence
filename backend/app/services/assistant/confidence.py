"""Confidence is derived from observable facts about the answer - no model-reported or invented score."""
from __future__ import annotations

from app.schemas.assistant import ChatResponse, Confidence

_VERIFY = {"verified": "The wording passed the citation and number checks.",
           "template_fallback": "The answer was built directly from catalog values.",
           "deterministic": "The answer was produced by backend rules, without model wording."}


def assess(res: ChatResponse) -> Confidence:
    reasons = [_VERIFY[res.grounding.status]]
    if res.clarification or (not res.sources and res.intent in ("out_of_scope", "unclear", "blocked")):
        return Confidence(level="not_applicable", reasons=["No factual claim was made."])
    level = 2  # 2 high, 1 medium, 0 low
    if not res.sources:
        return Confidence(level="low", reasons=reasons + ["No datasheet citation supports this answer."])
    statuses = list(res.product_statuses.values())
    if statuses and "CONFIRMED" not in statuses:
        level = 0
        reasons.append("No product is confirmed by the catalog to meet the requirement.")
    elif "UNVERIFIED" in statuses:
        level = min(level, 1)
        reasons.append("Some products could not be verified from the catalog.")
    flags = sum(1 for x in res.limitations if x.startswith(("[Conflict]", "[Ambiguous]")))
    if flags:
        level = min(level, 1)
        reasons.append(f"{flags} datasheet conflict or ambiguity note(s) apply.")
    if any("basis stated" in x or "not directly comparable" in x for x in res.limitations):
        level = min(level, 1)
        reasons.append("Some figures have an unstated or different measurement basis.")
    if level == 2:
        reasons.append(f"Backed by {len(res.sources)} datasheet citation(s) with no open flags.")
    return Confidence(level=("low", "medium", "high")[level], reasons=reasons)
