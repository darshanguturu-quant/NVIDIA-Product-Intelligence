"""In-memory domain objects built from the Excel catalog. Immutable; nothing here is invented."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

BasisSource = Literal["table", "summary", "attribute", "unstated"]


@dataclass(frozen=True)
class Spec:
    spec_id: str
    product_id: str
    spec_type: str
    attribute: str
    value: str | None
    source_pdf: str
    page: int
    flag_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class Flag:
    flag_id: str
    product_id: str
    severity: str  # CONFLICT | AMBIGUOUS | INFO
    kind: str
    attribute: str | None
    message: str
    source_pdf: str
    page: int


@dataclass(frozen=True)
class Basis:
    """Precision / sparsity / mode that qualify a performance number, and where that was stated."""
    precision: str | None = None   # INT8, FP4, FP32 ...
    sparsity: str | None = None    # sparse | dense
    mode: str | None = None        # base | super (only if the datasheet labels it)
    source: BasisSource = "unstated"
    text: str | None = None


@dataclass(frozen=True)
class Figure:
    spec: Spec
    metric: str            # AI_TOPS | FP4_TFLOPS | FP32_TFLOPS
    number: float
    unit: str
    mode: str | None       # "super" if the attribute is labelled Super mode, else None (not labelled)
    basis: Basis


@dataclass
class Product:
    product_id: str
    name: str
    source_pdf: str
    pages: int
    summary: Spec | None
    specs: list[Spec] = field(default_factory=list)       # table rows only
    flags: list[Flag] = field(default_factory=list)
    # derived (see services/derive.py)
    category: str = "unknown"
    category_basis: str = ""
    figures: list[Figure] = field(default_factory=list)

    def all(self, attribute: str) -> list[Spec]:
        return [s for s in self.specs if s.attribute == attribute]

    def get(self, attribute: str) -> Spec | None:
        for s in self.specs:
            if s.attribute == attribute:
                return s
        return None

    def value(self, attribute: str) -> str | None:
        s = self.get(attribute)
        return s.value if s else None
