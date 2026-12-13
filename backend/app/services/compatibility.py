"""Deterministic compatibility analysis. Absence of information is never reported as compatibility or incompatibility."""
from __future__ import annotations

from dataclasses import dataclass, field

from app.models.domain import Product, Spec
from app.schemas.query import QuerySpec
from app.services.assistant.resolve import _tokens
from app.services.catalog import Catalog
from app.services.criteria import Result, evaluate

VERDICT_TEXT = {
    "LISTED": "the system datasheet lists this module",
    "SAME_FAMILY_UNCONFIRMED": "same module family, but the system datasheet does not confirm this exact module",
    "NOT_STATED": "the system datasheet does not state support for this module",
    "UNVERIFIABLE": "the catalog has no module information to decide this",
    "NOT_A_PAIR": "module compatibility applies to one module and one system or kit",
}


@dataclass
class PairResult:
    verdict: str
    summary: str
    evidence: list[tuple[Product, Spec]] = field(default_factory=list)


def module_pair(a: Product, b: Product) -> PairResult:
    if (a.category == "module") == (b.category == "module"):
        return PairResult("NOT_A_PAIR", f"{a.name} and {b.name}: {VERDICT_TEXT['NOT_A_PAIR']}.")
    module, system = (a, b) if a.category == "module" else (b, a)
    listed, fam_s, fam_m = system.get("Compute Modules"), system.get("Compute Module Families"), module.get("Compute Module Families")
    ev = [(system, s) for s in (listed, fam_s) if s and s.value]
    if fam_m and fam_m.value:
        ev.append((module, fam_m))
    if listed and listed.value and _tokens(module.name) <= _tokens(listed.value):
        verdict = "LISTED"
    elif fam_s and fam_s.value and fam_m and fam_m.value:
        verdict = "SAME_FAMILY_UNCONFIRMED" if _tokens(fam_m.value) <= _tokens(fam_s.value) else "NOT_STATED"
    else:
        verdict = "UNVERIFIABLE"
    return PairResult(verdict, f"{system.name} with {module.name}: {VERDICT_TEXT[verdict]}.", ev)


def systems_for(catalog: Catalog, module: Product) -> list[tuple[Product, PairResult]]:
    out = [(p, module_pair(module, p)) for p in catalog.products.values() if p.category != "module"]
    order = {"LISTED": 0, "SAME_FAMILY_UNCONFIRMED": 1}
    return sorted((t for t in out if t[1].verdict in order), key=lambda t: (order[t[1].verdict], t[0].name))


def requirement_check(product: Product, q: QuerySpec) -> tuple[str, list[Result]]:
    res = evaluate(product, q)
    states = {r.status for r in res}
    overall = "INCOMPATIBLE" if "NOT_MET" in states else "UNVERIFIED" if "UNVERIFIED" in states or not res else "COMPATIBLE"
    return overall, res
