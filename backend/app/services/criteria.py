"""Deterministic requirement evaluation. One engine powers filtering AND recommendations.

Status semantics
  MET         the catalog confirms the requirement
  NOT_MET     the catalog states a value that violates it
  UNVERIFIED  the catalog has no value (or no stated basis) to decide - never treated as met or unmet
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app.models.domain import Figure, Product, Spec
from app.schemas.query import FEATURES, QuerySpec
from app.services.parsing import norm_text, parse_quantity

POWER_ATTRS = ("Power Envelope", "Power Envelope, Super mode", "Max Power Consumption")
METRIC_LABEL = {"AI_TOPS": "AI performance (TOPS)", "FP4_TFLOPS": "FP4 AI performance (TFLOPS)",
                "FP32_TFLOPS": "FP32 performance (TFLOPS)"}


@dataclass
class Result:
    requirement: str
    label: str
    status: str
    detail: str
    evidence: list[Spec] = field(default_factory=list)
    caveats: list[str] = field(default_factory=list)

    @property
    def flag_ids(self) -> list[str]:
        return sorted({f for s in self.evidence for f in s.flag_ids})


def _mode_ok(fig_mode: str | None, mode: str) -> bool:
    return mode == "any" or (mode == "super") == (fig_mode == "super")


def _unverified(req, label, why, ev=()):
    return Result(req, label, "UNVERIFIED", why, list(ev))


def _fmt(n: float) -> str:
    return f"{n:g}"


# -- individual criteria -------------------------------------------------------------------------
def _category(p: Product, q: QuerySpec):
    want = q.category or []
    ev = [s for s in [p.get("Device Type") or p.get("Manufacturer")] if s]
    ok = p.category in want
    return Result("category", "Category: " + " or ".join(c.replace("_", " ") for c in want), "MET" if ok else "NOT_MET",
                  f"Category is '{p.category}' ({p.category_basis}).", ev)


def _text_attr(p: Product, req: str, attr: str, wanted: str, exact: bool = False):
    s = p.get(attr)
    label = f"{attr} {'=' if exact else 'contains'} '{wanted}'"
    if not s or not s.value:
        return _unverified(req, label, f"Catalog has no '{attr}' for this product.")
    ok = norm_text(s.value) == norm_text(wanted) if exact else norm_text(wanted) in norm_text(s.value)
    return Result(req, label, "MET" if ok else "NOT_MET", f"{attr} = {s.value}.", [s])


def _ai(p: Product, q: QuerySpec):
    metric, lo, hi = q.ai_metric, q.min_ai_performance, q.max_ai_performance
    bounds = " ".join(x for x in (f">= {_fmt(lo)}" if lo is not None else "", f"<= {_fmt(hi)}" if hi is not None else "") if x)
    label = f"{METRIC_LABEL[metric]} {bounds}".strip()
    if q.ai_precision:
        label += f", precision {q.ai_precision} stated"
    if q.ai_sparsity:
        label += f", {q.ai_sparsity} stated"
    if q.mode != "any":
        label += f" ({q.mode} mode)"
    figs: list[Figure] = [f for f in p.figures if f.metric == metric and _mode_ok(f.mode, q.mode)]
    if not figs:
        return _unverified("ai_performance", label,
                           f"Catalog has no {METRIC_LABEL[metric]} figure for this product"
                           f"{'' if q.mode == 'any' else f' in {q.mode} mode'}; other metrics are not substituted.")
    best: tuple[int, Figure, str] | None = None  # rank: 2 MET, 1 UNVERIFIED, 0 NOT_MET
    for f in figs:
        in_range = (lo is None or f.number >= lo) and (hi is None or f.number <= hi)
        checks = []
        if q.ai_precision:
            checks.append(None if f.basis.precision is None else f.basis.precision == q.ai_precision)
        if q.ai_sparsity:
            checks.append(None if f.basis.sparsity is None else f.basis.sparsity == q.ai_sparsity)
        if not in_range or False in checks:
            rank, why = 0, "value outside range" if not in_range else "stated basis differs from required"
        elif None in checks:
            rank, why = 1, "required precision/sparsity basis is not stated in the datasheet"
        else:
            rank, why = 2, ""
        if best is None or rank > best[0]:
            best = (rank, f, why)
    rank, f, why = best
    status = {2: "MET", 1: "UNVERIFIED", 0: "NOT_MET"}[rank]
    caveats = []
    if f.basis.source == "unstated" and metric == "AI_TOPS":
        caveats.append("Precision/sparsity basis for this TOPS figure is not stated in the datasheet.")
    elif f.basis.source == "summary":
        caveats.append(f"Basis ('{f.basis.text}') is stated only in the datasheet summary text, not the table.")
    detail = f"{f.spec.attribute} = {f.spec.value}" + (f" [basis: {f.basis.text}]" if f.basis.text else "") + \
        (f" - {why}" if why else "")
    return Result("ai_performance", label, status, detail + ".", [f.spec], caveats)


def _ram(p: Product, q: QuerySpec):
    lo, hi = q.min_ram_gb, q.max_ram_gb
    label = "Memory " + " ".join(x for x in (f">= {_fmt(lo)} GB" if lo is not None else "", f"<= {_fmt(hi)} GB" if hi is not None else "") if x)
    s = p.get("Memory")
    qty = parse_quantity(s.value) if s else None
    if not s or not qty or qty.unit != "GB":
        return _unverified("ram_gb", label, "Catalog has no 'Memory' value in GB for this product.")
    ok = (lo is None or qty.high >= lo) and (hi is None or qty.high <= hi)
    note = [f"This is the {p.category} datasheet's memory figure."] if p.category == "system" else []
    return Result("ram_gb", label, "MET" if ok else "NOT_MET", f"Memory = {s.value}.", [s], note)


def _power(p: Product, q: QuerySpec):
    label = f"Power <= {_fmt(q.max_power_w)} W" + (f" ({q.mode} mode)" if q.mode != "any" else "")
    rows = [s for a in POWER_ATTRS for s in p.all(a) if _mode_ok("super" if "Super" in a else None, q.mode)]
    parsed = [(s, parse_quantity(s.value)) for s in rows]
    parsed = [(s, x) for s, x in parsed if x and x.unit == "W"]
    if not parsed:
        return _unverified("max_power_w", label, "Catalog has no power figure in W for this product.")
    ok = [(s, x) for s, x in parsed if x.high <= q.max_power_w]
    if ok:
        s, x = ok[0]
        over = [t for t, y in parsed if y.high > q.max_power_w]
        cav = [f"{t.attribute} = {t.value} exceeds {_fmt(q.max_power_w)} W." for t in over]
        return Result("max_power_w", label, "MET", f"{s.attribute} = {s.value}.", [s], cav)
    s = parsed[0][0]
    return Result("max_power_w", label, "NOT_MET", "; ".join(f"{t.attribute} = {t.value}" for t, _ in parsed) + ".",
                  [t for t, _ in parsed])


def _temp(p: Product, req: str, label: str, attr: str, test) -> Result:
    s = p.get(attr)
    qty = parse_quantity(s.value) if s else None
    if not s or not qty:
        return _unverified(req, label, f"Catalog has no '{attr}' for this product (NVIDIA module datasheets list "
                           "thermal limits, not an operating temperature range).")
    cond = p.get("Operating Temp Condition")
    ev = [s] + ([cond] if cond else [])
    cav = [f"Operating range is conditional: {cond.value}."] if cond and cond.value else []
    return Result(req, label, "MET" if test(qty.low) else "NOT_MET", f"{attr} = {s.value}.", ev, cav)


def _feature(p: Product, key: str):
    attr = FEATURES[key]
    s = p.get(attr)
    label = f"{attr} = Yes"
    if not s or not s.value:
        return _unverified(f"feature:{key}", label, f"Catalog does not list '{attr}' (absence is not treated as 'No').")
    return Result(f"feature:{key}", label, "MET" if norm_text(s.value) == "yes" else "NOT_MET", f"{attr} = {s.value}.", [s])


def _count(p: Product, req: str, attr: str, need: int):
    label = f"{attr} >= {need}"
    s = p.get(attr)
    qty = parse_quantity(s.value) if s else None
    if not s or not qty:
        return _unverified(req, label, f"Catalog does not list '{attr}' for this product (absence is not treated as 0).")
    return Result(req, label, "MET" if qty.high >= need else "NOT_MET", f"{attr} = {s.value}.", [s])


def _cellular(p: Product, want: str):
    s = p.get("Cellular")
    label = f"Cellular = {want}"
    if not s or not s.value:
        return _unverified("cellular", label, "Catalog does not list 'Cellular' for this product.")
    negative = norm_text(s.value) in {"no", "none", "n/a", "not available", "-"}     # an explicit "No" is never a cellular option
    ok = not negative and (norm_text(want) == "any" or norm_text(want) in norm_text(s.value))
    return Result("cellular", label, "MET" if ok else "NOT_MET", f"Cellular = {s.value}.", [s])


def evaluate(p: Product, q: QuerySpec) -> list[Result]:
    out: list[Result] = []
    if q.category:
        out.append(_category(p, q))
    if q.platform:
        out.append(_text_attr(p, "platform", "Compute Platforms", q.platform))
    if q.manufacturer:
        out.append(_text_attr(p, "manufacturer", "Manufacturer", q.manufacturer))
    if q.lifecycle:
        out.append(_text_attr(p, "lifecycle", "Lifecycle Status", q.lifecycle, exact=True))
    if q.ai_metric and (q.min_ai_performance is not None or q.max_ai_performance is not None
                        or q.ai_precision or q.ai_sparsity):
        out.append(_ai(p, q))
    if q.min_ram_gb is not None or q.max_ram_gb is not None:
        out.append(_ram(p, q))
    if q.max_power_w is not None:
        out.append(_power(p, q))
    if q.min_temp_c_lt is not None:
        out.append(_temp(p, "min_temp_c_lt", f"Operates below {_fmt(q.min_temp_c_lt)} °C",
                         "Min Operating Temp (device)", lambda v: v < q.min_temp_c_lt))
    if q.min_temp_c_lte is not None:
        out.append(_temp(p, "min_temp_c_lte", f"Operates down to {_fmt(q.min_temp_c_lte)} °C or colder",
                         "Min Operating Temp (device)", lambda v: v <= q.min_temp_c_lte))
    if q.max_temp_c_gte is not None:
        out.append(_temp(p, "max_temp_c_gte", f"Operates up to {_fmt(q.max_temp_c_gte)} °C or hotter",
                         "Max Operating Temp (device)", lambda v: v >= q.max_temp_c_gte))
    for k in q.features or []:
        out.append(_feature(p, k))
    if q.cellular:
        out.append(_cellular(p, q.cellular))
    if q.min_gmsl_inputs is not None:
        out.append(_count(p, "min_gmsl_inputs", "GMSL Camera Inputs", q.min_gmsl_inputs))
    if q.min_mipi_inputs is not None:
        out.append(_count(p, "min_mipi_inputs", "MIPI Camera Inputs", q.min_mipi_inputs))
    if q.min_ethernet_ports is not None:
        out.append(_count(p, "min_ethernet_ports", "Ethernet Ports", q.min_ethernet_ports))
    return out
