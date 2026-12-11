"""Pure helpers for reading catalog value strings. They never alter the stored value; they only read it."""
from __future__ import annotations

import re
from dataclasses import dataclass

_N = r"-?\d[\d,]*(?:\.\d+)?"
_RANGE = re.compile(rf"(?P<lo>{_N})\s*[\u2013\u2014-]\s*(?P<hi>{_N})\s*(?P<unit>[^\d\s][^\s,;]*)?")   # en dash, em dash or hyphen between two numbers
_SINGLE = re.compile(rf"(?P<n>{_N})\s*(?P<unit>[^\d\s][^\s,;]*)?")
_PRECISION = re.compile(r"\b(INT8|INT4|FP4|FP8|FP16|BF16|FP32)\b", re.I)


@dataclass(frozen=True)
class Quantity:
    low: float
    high: float
    unit: str | None


def _f(s: str) -> float:
    return float(s.replace(",", ""))


def _unit(u: str | None) -> str | None:
    u = (u or "").rstrip(".,;:)")
    return u or None


def parse_quantity(text: str | None) -> Quantity | None:
    """'16 GB' -> 16 GB; '10–25 W' -> 10..25 W; '-25 °C' -> -25 °C. None if no number."""
    if not text:
        return None
    text = text.replace("\u2212", "-")                      # unicode minus -> ASCII (otherwise "\u221225 \u00b0C" would parse as +25)
    m = _RANGE.search(text)
    if m:
        return Quantity(_f(m["lo"]), _f(m["hi"]), _unit(m["unit"]))
    m = _SINGLE.search(text)
    if m:
        v = _f(m["n"])
        return Quantity(v, v, _unit(m["unit"]))
    return None


def parse_basis(text: str | None) -> tuple[str | None, str | None, str | None]:
    """'INT8 TOPS (sparse, Base)' -> ('INT8', 'sparse', 'base')."""
    if not text:
        return None, None, None
    p = _PRECISION.search(text)
    sparsity = "sparse" if re.search(r"\bsparse\b", text, re.I) else "dense" if re.search(r"\bdense\b", text, re.I) else None
    mode = "super" if re.search(r"\bsuper\b", text, re.I) else "base" if re.search(r"\bbase\b", text, re.I) else None
    return (p.group(1).upper() if p else None), sparsity, mode


def norm_text(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


def squash(s: str | None) -> str:
    return re.sub(r"[\s\-_/]+", "", (s or "").lower())
