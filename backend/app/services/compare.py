"""Side-by-side comparison of real catalog values. Never converts between metrics or fills gaps."""
from __future__ import annotations

from app.models.domain import Product
from app.schemas.results import CompareCell, CompareResponse, CompareRow
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.derive import FIGURE_ATTRS
from app.services.parsing import norm_text, parse_quantity

# Attributes where a larger value is a larger capability. Power, temperature, weight, dimensions, port counts etc.
# are deliberately absent: a higher value there is not "better", so no highest-value marker is produced.
HIGHER_PREFIXES = ("Max AI Performance", "Max FP4 AI Performance", "Max FP32 TFLOPS")
HIGHER_EXACT = {"Memory", "Memory Bandwidth (GB/s)", "Memory Bandwidth, Super mode (GB/s)", "CPU Cores",
                "GPU CUDA Cores", "Tensor Cores", "NVDLA Engines"}


def higher_is_better(attr: str) -> bool:
    return attr in HIGHER_EXACT or attr.startswith(HIGHER_PREFIXES)


LABEL = {"module": "NVIDIA module", "developer_kit": "developer kit", "board_kit": "board kit",
         "system": "complete third-party system"}


def _basis_key(p: Product, attr: str):
    f = next((f for f in p.figures if f.spec.attribute == attr), None)
    return f.basis if f else None


def compare(catalog: Catalog, products: list[Product], attributes: list[str] | None,
            differences_only: bool) -> CompareResponse:
    order: list[tuple[str, str]] = []
    for p in products:
        for s in p.specs:
            if (s.spec_type, s.attribute) not in order:
                order.append((s.spec_type, s.attribute))
    unknown_attrs: list[str] = []
    if attributes:
        wanted = {norm_text(a) for a in attributes}
        have = {norm_text(o[1]) for o in order}
        unknown_attrs = [a for a in attributes if norm_text(a) not in have]
        order = [o for o in order if norm_text(o[1]) in wanted]
    rows: list[CompareRow] = []
    for spec_type, attr in order:
        specs = {p.product_id: p.get(attr) for p in products}
        cells = [CompareCell(product_id=p.product_id, present=bool(specs[p.product_id] and specs[p.product_id].value),
                             value=specs[p.product_id].value if specs[p.product_id] else None,
                             source=pr.source_ref(specs[p.product_id]) if specs[p.product_id] else None,
                             flag_ids=list(specs[p.product_id].flag_ids) if specs[p.product_id] else [])
                 for p in products]
        present = [c for c in cells if c.present]
        values = {norm_text(c.value) for c in present}
        differs = len(values) > 1 or (0 < len(present) < len(cells))
        comparable, note = True, None
        if attr in FIGURE_ATTRS and len(present) > 1:
            bases = {c.product_id: _basis_key(next(p for p in products if p.product_id == c.product_id), attr)
                     for c in present}
            sig = {(b.precision, b.sparsity, b.mode == "super") for b in bases.values() if b}   # unlabelled and "Base" are the same; only Super differs
            unknown = [pid for pid, b in bases.items() if not b or b.precision is None
                       or (FIGURE_ATTRS[attr][0] != "FP32_TFLOPS" and b.sparsity is None)]
            if len(sig) > 1 or unknown:
                comparable = False
                note = "Precision/sparsity basis differs or is not stated: " + "; ".join(
                    f"{pid}: " + (b.text if b and b.text else "not stated") for pid, b in bases.items())
        highest: list[str] = []
        hib = higher_is_better(attr)
        if hib and comparable and len(present) > 1:
            qs = {c.product_id: parse_quantity(c.value) for c in present}
            units = {q.unit for q in qs.values() if q}
            if len(units) == 1 and all(qs.values()):
                top = max(q.high for q in qs.values())
                highest = [pid for pid, q in qs.items() if q.high == top] if len({q.high for q in qs.values()}) > 1 else []
        rows.append(CompareRow(spec_type=spec_type, attribute=attr, cells=cells, differs=differs,
                               directly_comparable=comparable, comparability_note=note, highest_product_ids=highest,
                               higher_is_better=hib))
    if differences_only:
        rows = [r for r in rows if r.differs]

    warnings: list[str] = []
    if unknown_attrs:
        warnings.append("Not found in any compared product (ignored): " + ", ".join(unknown_attrs) + ".")
    cats = {p.category for p in products}
    if len(cats) > 1:
        warnings.append("Products belong to different categories ("
                        + ", ".join(f"{p.name}: {LABEL.get(p.category, p.category)}" for p in products)
                        + "). Module, kit and complete-system figures describe different things and are not "
                        "directly equivalent.")
    for metric, name in (("AI_TOPS", "TOPS"), ("FP4_TFLOPS", "FP4 TFLOPS"), ("FP32_TFLOPS", "FP32 TFLOPS")):
        have = [p.name for p in products if any(f.metric == metric for f in p.figures)]
        if 0 < len(have) < len(products):
            warnings.append(f"Only {', '.join(have)} list {name}; the others do not, and metrics are never converted.")
    attrs_shown = {r.attribute for r in rows}
    flags = [f for p in products for f in p.flags
             if f.severity != "INFO" and (not f.attribute or f.attribute in attrs_shown)]
    if flags:
        warnings.append(f"{len(flags)} conflict/ambiguity flag(s) apply to the compared values (listed below the table header).")
    return CompareResponse(products=[pr.summary(p) for p in products], rows=rows, warnings=warnings,
                           flags=[pr.flag_out(f) for f in flags])
