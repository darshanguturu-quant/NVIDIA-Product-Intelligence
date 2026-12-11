"""Step 2: run the deterministic backend services and package the results as citable evidence."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.models.domain import Product, Spec
from app.schemas.assistant import Clarification, ClarificationOption
from app.schemas.query import ProductQuery, QuerySpec
from app.services.assistant.resolve import resolve
from app.services.assistant.understand import Understanding
from app.services.catalog import Catalog
from app.services.compare import compare
from app.services.criteria import METRIC_LABEL, POWER_ATTRS
from app.services.listing import run_query
from app.services.recommend import recommend

MAX_FACTS = 30
RANK_LABEL = {"ai_tops": "AI_TOPS", "fp4_tflops": "FP4_TFLOPS", "fp32_tflops": "FP32_TFLOPS"}
SYNONYMS = {"ram": "memory", "price": "price", "cost": "price", "temperature": "temp", "temp": "temp",
            "performance": "performance", "tops": "performance", "ai": "performance", "wattage": "power",
            "consumption": "power", "dimensions": "dimensions", "size": "dimensions"}


@dataclass
class Evidence:
    intent: str
    headline: str = ""
    facts: list[dict] = field(default_factory=list)
    sections: dict = field(default_factory=dict)
    limitations: list[str] = field(default_factory=list)
    products: list[Product] = field(default_factory=list)
    specs: dict[str, Spec] = field(default_factory=dict)
    statuses: dict[str, str] = field(default_factory=dict)   # product name -> CONFIRMED|UNVERIFIED|NOT_MET
    clarification: Clarification | None = None
    direct_reply: str | None = None                            # no LLM wording needed
    counts: dict = field(default_factory=dict)
    dropped: int = 0                                           # facts not shown because of MAX_FACTS

    def fact(self, spec: Spec, product: Product, note: str | None = None) -> str:
        self.specs[spec.spec_id] = spec
        if not any(f["id"] == spec.spec_id for f in self.facts):
            if len(self.facts) < MAX_FACTS:
                f = {"id": spec.spec_id, "product": product.name, "attribute": spec.attribute, "value": spec.value}
                if note:
                    f["note"] = note
                self.facts.append(f)
            else:
                self.dropped += 1
        return spec.spec_id

    def limit(self, text: str) -> None:
        if text and text not in self.limitations:
            self.limitations.append(text)

    def add_product(self, p: Product) -> None:
        if p not in self.products:
            self.products.append(p)


def _flag_limits(ev: Evidence, catalog: Catalog) -> None:
    if ev.intent in ("compare", "product_info", "spec_lookup"):   # product-level notes (summary-only values, config-dependent figures)
        for p in ev.products:
            attrs = {sp.attribute for sp in p.specs}
            for f in p.flags:
                if f.severity != "INFO" and (not f.attribute or f.attribute not in attrs) and not any(f.message in l for l in ev.limitations):
                    ev.limit(f"[{f.severity.title()}] {p.name}: {f.message}")
    for sid, spec in list(ev.specs.items()):
        for f in catalog.flags_for(spec.flag_ids):
            if f.severity != "INFO" and not any(f.message in l for l in ev.limitations):
                ev.limit(f"[{f.severity.title()}] {catalog.products[f.product_id].name}: {f.message}")


def _basis_text(f) -> str:
    b = f.basis
    return b.text if b.text else "basis not stated in datasheet"


def _scope_notes(ev: Evidence, rows: list[dict], with_modes: bool = False) -> None:
    """Honest scope warnings: modules, kits and complete systems (and Base vs Super figures) are different things."""
    cats = {r["category"] for r in rows}
    if len(cats) > 1:
        ev.limit("These results mix different kinds of products (" + ", ".join(sorted(c.replace("_", " ") for c in cats))
                 + "). Module, kit and complete-system figures describe different things and are not directly equivalent; "
                   "ask for a specific category (for example 'modules' or 'systems') to compare like with like.")
    if with_modes and any("(Super mode)" in (r.get("basis") or "") for r in rows) and any("(Super mode)" not in (r.get("basis") or "") for r in rows):
        ev.limit("Rows marked Super mode are the Super-mode figure and are not comparable with unmarked (base / unlabelled) figures.")


# ---------------- rank
def _rank(catalog: Catalog, u: Understanding, qs: QuerySpec | None) -> Evidence:
    ev = Evidence("rank")
    keys = u.rank_by or ["ai_tops", "fp4_tflops"]
    base = qs.model_dump(exclude_none=True) if qs else {}
    mode = base.pop("mode", "any")
    heads, rankings = [], {}
    for key in keys:
        q = ProductQuery(**base, sort=key, order=u.order, limit=100, include_unverified=False)
        res = run_query(catalog, q)                     # products that cannot be verified against the filters are NOT ranked
        items = res.items
        if res.unverified:
            ev.limit(f"{len(res.unverified)} product(s) could not be verified against the requested filters and are not ranked: "
                     f"{', '.join(x.name for x in res.unverified[:6])}{'...' if len(res.unverified) > 6 else ''}.")
        rows = []
        for item in items:
            p = catalog.products[item.product_id]
            specs = _metric_specs(p, key, mode)
            if not specs:
                continue
            ev.add_product(p)
            top = max(specs, key=lambda s: s[1]) if u.order == "desc" else min(specs, key=lambda s: s[1])
            note = None
            if key in RANK_LABEL:
                fig = next(f for f in p.figures if f.spec.spec_id == top[0].spec_id)
                note = _basis_text(fig) + (" (Super mode)" if fig.mode == "super" else "")
                if fig.basis.source == "unstated":
                    ev.limit(f"{p.name}: the {top[0].attribute} figure has no precision/sparsity basis stated in its datasheet.")
            rows.append({"rank": len(rows) + 1, "product": p.name, "category": p.category, "attribute": top[0].attribute,
                         "value": top[0].value, "basis": note, "id": top[0].spec_id})
            if len(rows) >= u.limit:
                break
        for r in rows:
            ev.fact(catalog.specs[r["id"]], catalog.products[next(i.product_id for i in items if i.name == r["product"])], r["basis"])
        rankings[key] = rows
        label = METRIC_LABEL.get(RANK_LABEL.get(key, ""), key)
        if rows:
            heads.append(f"By {label}: {rows[0]['product']} ({rows[0]['attribute']} = {rows[0]['value']})")
        else:
            heads.append(f"No product in scope lists {label}.")
        missing = len(items) - len([1 for i in items if _metric_specs(catalog.products[i.product_id], key, mode)])
        if missing:
            ev.limit(f"{missing} product(s) in scope list no {label} figure and are not ranked by it.")
    _scope_notes(ev, [r for rows in rankings.values() for r in rows], with_modes=True)
    if len(keys) > 1:
        ev.limit("Each metric is ranked separately; INT8/other TOPS, FP4 TFLOPS and FP32 TFLOPS are different "
                 "measures and are never converted or merged into one ranking.")
    ev.sections["rankings"] = rankings
    ev.headline = " | ".join(heads)
    ev.counts = {k: len(v) for k, v in rankings.items()}
    return ev


def _metric_specs(p: Product, key: str, mode: str = "any") -> list[tuple[Spec, float]]:
    from app.services.parsing import parse_quantity
    if key in RANK_LABEL:
        return [(f.spec, f.number) for f in p.figures if f.metric == RANK_LABEL[key] and (mode == "any" or (mode == "super") == (f.mode == "super"))]
    attrs = ["Memory"] if key == "ram_gb" else list(POWER_ATTRS)
    out = []
    for a in attrs:
        for s in p.all(a):
            q = parse_quantity(s.value)
            if q:
                out.append((s, q.high))
    return out


# ---------------- compare
def _compare(catalog: Catalog, u: Understanding) -> Evidence:
    ev = Evidence("compare")
    res = resolve(catalog, u.product_names)
    if res.ambiguous or res.unresolved or len(res.resolved) < 2:
        return _need_products(ev, res, "compare")
    r = compare(catalog, res.resolved, None, False)
    for p in res.resolved:
        ev.add_product(p)
    rows, n, total_diff = [], 0, sum(1 for x in r.rows if x.differs)
    for row in r.rows:
        if not row.differs or n >= 18:
            continue
        n += 1
        vals = {}
        for c, p in zip(row.cells, res.resolved):
            if c.present:
                ev.fact(catalog.specs[c.source.spec_id], p)
            vals[p.name] = c.value
        rows.append({"attribute": row.attribute, **({} if row.directly_comparable else {"directly_comparable": False}),
                     **({"note": row.comparability_note} if row.comparability_note else {})})
        if not row.directly_comparable:
            ev.limit(f"'{row.attribute}' is not directly comparable: {row.comparability_note}")
    if total_diff > n:
        ev.limit(f"Only the first {n} of {total_diff} differing attributes are shown; ask about a specific attribute to see the rest.")
    ev.sections["differing_attributes"] = rows
    for w in r.warnings:
        ev.limit(w)
    for f in r.flags:
        ev.limit(f"[{f.severity.title()}] {catalog.products[f.product_id].name}: {f.message}")
    ev.headline = f"{' vs '.join(p.name for p in res.resolved)}: {total_diff} attribute(s) differ in the catalog."
    ev.counts = {"differing_attributes": total_diff, "shown": len(rows)}
    return ev


def _need_products(ev: Evidence, res, what: str) -> Evidence:
    if res.ambiguous:
        mention, cands = res.ambiguous[0]
        ev.clarification = Clarification(question=(f"'{mention}' is not in the catalog. Did you mean {cands[0].name}?" if len(cands) == 1
                                                   else f"'{mention}' matches several catalog products. Which one do you mean?"),
                                         options=[ClarificationOption(product_id=c.product_id, name=c.name) for c in cands[:6]])
        ev.direct_reply = ev.clarification.question
    elif res.unresolved:
        ev.direct_reply = ("I couldn't find a catalog product matching: " + ", ".join(f"'{m}'" for m in res.unresolved)
                           + ". Ask me to search or list products to see what is available.")
    else:
        ev.direct_reply = f"Please name at least two products to {what}."
    return ev


# ---------------- filter / recommend
def _filter(catalog: Catalog, u: Understanding, qs: QuerySpec | None) -> Evidence:
    ev = Evidence("filter")
    if not qs or not qs.active():
        ev.direct_reply = "Which requirement should I filter on (for example operating temperature, memory, power or connectivity)?"
        return ev
    q = ProductQuery(**qs.model_dump(exclude_none=True), limit=100, include_unverified=False)
    out = run_query(catalog, q)
    confirmed = []
    for item in out.items:
        p = catalog.products[item.product_id]
        ev.add_product(p)
        ev.statuses[p.name] = "CONFIRMED"
        crits = []
        for c in out.criteria.get(p.product_id, []):
            for s in c.evidence:
                ev.fact(catalog.specs[s.spec_id], p)
            crits.append({"requirement": c.label, "detail": c.detail})
            for cav in c.caveats:
                ev.limit(f"{p.name}: {cav}")
        confirmed.append({"product": p.name, "category": p.category, "met": crits})
    unver = []
    for u_ in out.unverified:
        ev.statuses[u_.name] = "UNVERIFIED"
        unver.append({"product": u_.name, "unverifiable": u_.requirements})
    if unver:
        reqs = sorted({r for x in unver for r in x["unverifiable"]})
        ev.limit(f"{len(unver)} product(s) could not be verified for: {'; '.join(reqs)} - the catalog has no value to confirm "
                 f"or rule them out ({', '.join(x['product'] for x in unver[:8])}{'...' if len(unver) > 8 else ''}). "
                 "They are not confirmed matches.")
    if not qs.category:
        _scope_notes(ev, confirmed)
    ev.sections.update(confirmed_matches=confirmed, unverified_not_confirmed=[x["product"] for x in unver])
    names = [c["product"] for c in confirmed]
    ev.headline = (f"{len(names)} product(s) confirmed by the catalog: {', '.join(names)}." if names
                   else "No product is confirmed by the catalog to meet this requirement.")
    ev.counts = {"confirmed": len(names), "unverified": len(unver)}
    return ev


def _recommend(catalog: Catalog, u: Understanding, qs: QuerySpec | None) -> Evidence:
    ev = Evidence("recommend")
    if not qs or not qs.active():
        ev.direct_reply = "What are your requirements (for example form factor, memory, power, temperature or I/O)?"
        return ev
    r = recommend(catalog, qs, limit=max(u.limit, 3), include_partial=True)
    recs = []
    for rec in r.recommendations:
        p = catalog.products[rec.product.product_id]
        ev.add_product(p)
        status = {"FULL_MATCH": "CONFIRMED", "MATCH_PENDING_VERIFICATION": "UNVERIFIED", "PARTIAL_MATCH": "NOT_MET"}[rec.fit]
        ev.statuses[p.name] = status
        for c in rec.met + rec.not_met:
            for s in c.evidence:
                ev.fact(catalog.specs[s.spec_id], p)
        recs.append({"rank": rec.rank, "product": p.name, "category": p.category, "status": status,
                     "met": [{"requirement": c.label, "detail": c.detail} for c in rec.met],
                     "not_met": [{"requirement": c.label, "detail": c.detail} for c in rec.not_met],
                     "unverified": [{"requirement": c.label, "detail": c.detail} for c in rec.unverified]})
        for c in rec.caveats:
            ev.limit(f"{p.name}: {c}")
        if rec.unverified:
            ev.limit(f"{p.name}: could not verify {'; '.join(c.label for c in rec.unverified)} from the catalog - not a confirmed match.")
        if rec.not_met:
            ev.limit(f"{p.name} does not meet: {'; '.join(c.label for c in rec.not_met)}.")
    if not qs.category:
        _scope_notes(ev, recs)
    ev.sections["recommendations"] = recs
    full = [x["product"] for x in recs if x["status"] == "CONFIRMED"]
    ev.headline = (f"Confirmed match: {', '.join(full)}." if full else
                   "No product is fully confirmed by the catalog; the closest candidates need verification or miss a requirement.")
    ev.counts = {"confirmed": len(full), "listed": len(recs)}
    return ev


# ---------------- spec lookup / product info
def _match_attrs(p: Product, term: str) -> list[Spec]:
    toks = {SYNONYMS.get(t, t) for t in re.findall(r"[a-z0-9]+", term.lower())} - {"of", "the", "what", "is", "a"}
    if not toks:
        return []
    scored = []
    for s in p.specs:
        a = s.attribute.lower()
        score = sum(1 for t in toks if t in a)
        if score:
            scored.append((score, s))
    if not scored:
        return []
    top = max(sc for sc, _ in scored)
    return [s for sc, s in scored if sc == top][:8]


def _lookup(catalog: Catalog, u: Understanding) -> Evidence:
    ev = Evidence("spec_lookup")
    res = resolve(catalog, u.product_names)
    if res.ambiguous or res.unresolved or not res.resolved:
        return _need_products(ev, res, "look up")
    term = (u.attribute or "").strip()
    if not term:
        return _info(catalog, u, res.resolved)
    found_any = False
    heads = []
    for p in res.resolved[:3]:
        ev.add_product(p)
        specs = _match_attrs(p, term)
        if specs:
            found_any = True
            for s in specs:
                ev.fact(s, p)
            heads.append(f"{p.name}: " + "; ".join(f"{s.attribute} = {s.value}" for s in specs))
            continue
        hit = p.summary if p.summary and term.lower() in (p.summary.value or "").lower() else None
        if hit:
            found_any = True
            ev.fact(hit, p, "stated only in the datasheet summary text, not as a catalog attribute")
            heads.append(f"{p.name}: '{term}' appears only in the datasheet summary text.")
        else:
            avail = sorted({s.attribute for s in p.specs})
            ev.limit(f"The catalog has no '{term}' for {p.name}. Attributes available for it: {', '.join(avail[:14])}"
                     f"{'...' if len(avail) > 14 else ''}.")
            heads.append(f"The catalog has no '{term}' for {p.name}.")
    ev.headline = " ".join(heads)
    ev.sections["not_in_catalog"] = [] if found_any else [term]
    return ev


def _info(catalog: Catalog, u: Understanding, prods: list[Product] | None = None) -> Evidence:
    ev = Evidence("product_info")
    res = None
    if prods is None:
        res = resolve(catalog, u.product_names)
        if res.ambiguous or res.unresolved or not res.resolved:
            return _need_products(ev, res, "describe")
        prods = res.resolved
    for p in prods[:3]:
        ev.add_product(p)
        for a in ("Device Type", "Memory", "Power Envelope", "Power Envelope, Super mode", "Max Power Consumption",
                  "Min Operating Temp (device)", "Max Operating Temp (device)", "Form Factor"):
            for s in p.all(a):
                ev.fact(s, p)
        for f in p.figures:
            if f.metric != "FP32_TFLOPS":
                ev.fact(f.spec, p, _basis_text(f))
        if p.summary:
            ev.fact(p.summary, p)
    ev.headline = f"Catalog entry for {', '.join(p.name for p in prods[:3])}."
    return ev


def gather(catalog: Catalog, u: Understanding, qs: QuerySpec | None) -> Evidence:
    if u.intent == "out_of_scope":
        ev = Evidence("out_of_scope")
        ev.direct_reply = ("I can only answer questions about the NVIDIA Jetson/IGX products and partner systems in the catalog: "
                           "finding, filtering, comparing, recommending products and looking up their specifications.")
        return ev
    ev = {"rank": lambda: _rank(catalog, u, qs), "compare": lambda: _compare(catalog, u),
          "filter": lambda: _filter(catalog, u, qs), "recommend": lambda: _recommend(catalog, u, qs),
          "spec_lookup": lambda: _lookup(catalog, u), "product_info": lambda: _info(catalog, u)}[u.intent]()
    _flag_limits(ev, catalog)
    if ev.dropped:
        ev.limit(f"{ev.dropped} further catalog value(s) are not shown to keep this answer short; ask about a specific attribute to see them.")
    return ev
