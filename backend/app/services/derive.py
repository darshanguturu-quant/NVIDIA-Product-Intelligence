"""Derived, clearly-labelled fields (category, performance figures with their stated basis)."""
from __future__ import annotations

import re

from app.models.domain import Basis, Figure, Product
from app.services.parsing import parse_basis, parse_quantity

# attribute -> (metric, mode label)
FIGURE_ATTRS: dict[str, tuple[str, str | None]] = {
    "Max AI Performance (TOPS)": ("AI_TOPS", None),
    "Max AI Performance, Super mode (TOPS)": ("AI_TOPS", "super"),
    "Max FP4 AI Performance (TFLOPS)": ("FP4_TFLOPS", None),
    "Max FP32 TFLOPS": ("FP32_TFLOPS", None),
    "Max FP32 TFLOPS, Super mode": ("FP32_TFLOPS", "super"),
}
METRICS = ("AI_TOPS", "FP4_TFLOPS", "FP32_TFLOPS")
FIXED_PRECISION = {"FP4_TFLOPS": "FP4", "FP32_TFLOPS": "FP32"}

_CLAIM = re.compile(
    r"(?P<num>\d[\d,]*(?:\.\d+)?)\s*(?P<fmt>INT8 TOPS|FP4 TFLOPS|FP16 TFLOPS|FP16 GFLOPS|TOPS|TFLOPS|GFLOPS)"
    r"(?:\s*\((?P<qual>sparse|dense|Super mode)\))?", re.I)

DEVICE_TYPE_CATEGORY = {"System-on-Module": "module", "Developer Kit": "developer_kit", "Board Kit": "board_kit"}


def derive_category(p: Product) -> tuple[str, str]:
    dt = p.value("Device Type")
    if dt in DEVICE_TYPE_CATEGORY:
        return DEVICE_TYPE_CATEGORY[dt], f"Device Type = '{dt}'"
    if p.value("Manufacturer"):
        return "system", "no Device Type; third-party Manufacturer listed (complete system)"
    return "unknown", "no Device Type or Manufacturer in datasheet"


def _basis_for(p: Product, attr: str, metric: str, number: float, mode: str | None) -> Basis:
    if metric in FIXED_PRECISION:  # precision is part of the attribute name
        sparsity, text = None, attr
        for m in _CLAIM.finditer(p.summary.value or "" if p.summary else ""):
            if float(m["num"].replace(",", "")) == number and m["qual"] and m["qual"].lower() in ("sparse", "dense"):
                sparsity, text = m["qual"].lower(), m.group(0)          # keep the datasheet wording, e.g. "2070 FP4 TFLOPS (sparse)"
        src = "summary" if sparsity else "attribute"
        return Basis(FIXED_PRECISION[metric], sparsity, mode, src, text)
    # AI TOPS: the table's "AI Performance Basis" row wins if it covers this mode.
    brow = p.get("AI Performance Basis")
    if brow and brow.value and (mode != "super" or re.search(r"super", brow.value, re.I)):
        prec, sp, m_ = parse_basis(brow.value)
        return Basis(prec, sp, mode or m_, "table", brow.value)
    for m in _CLAIM.finditer(p.summary.value or "" if p.summary else ""):
        if float(m["num"].replace(",", "")) == number:
            fmt = m["fmt"].upper()
            prec = fmt.split()[0] if fmt.split()[0] in ("INT8", "FP4", "FP16") else None
            qual = (m["qual"] or "").lower()
            sp = qual if qual in ("sparse", "dense") else None
            if prec or sp:
                return Basis(prec, sp, mode, "summary", m.group(0))
    return Basis(None, None, mode, "unstated", None)


def build_figures(p: Product) -> list[Figure]:
    out = []
    for attr, (metric, mode) in FIGURE_ATTRS.items():
        for spec in p.all(attr):
            q = parse_quantity(spec.value)
            if not q or not spec.value:
                continue
            out.append(Figure(spec, metric, q.high, q.unit or "", mode, _basis_for(p, attr, metric, q.high, mode)))
    return out


def enrich(p: Product) -> None:
    p.category, p.category_basis = derive_category(p)
    p.figures = build_figures(p)
