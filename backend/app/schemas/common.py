from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Category = Literal["module", "developer_kit", "board_kit", "system"]


class SourceRef(BaseModel):
    """Exact provenance of one catalog value."""
    datasheet: str = Field(description="Original datasheet PDF filename")
    page: int
    attribute: str
    value: str | None
    spec_id: str


class SpecOut(BaseModel):
    spec_id: str
    spec_type: str
    attribute: str
    value: str | None = Field(description="Verbatim catalog value (original units/wording); null when not in catalog")
    source: SourceRef
    flag_ids: list[str] = []


class FlagOut(BaseModel):
    flag_id: str
    product_id: str
    severity: Literal["CONFLICT", "AMBIGUOUS", "INFO"]
    kind: str
    attribute: str | None
    message: str
    source_pdf: str
    page: int


class BasisOut(BaseModel):
    precision: str | None = Field(None, description="e.g. INT8, FP4, FP32; null = not stated")
    sparsity: str | None = Field(None, description="sparse | dense; null = not stated")
    mode: str | None = Field(None, description="super if labelled Super mode; base if the basis row says Base")
    source: Literal["table", "summary", "attribute", "unstated"]
    text: str | None = None


class FigureOut(BaseModel):
    """A performance figure. Metrics are never interchangeable: AI_TOPS != FP4_TFLOPS != FP32_TFLOPS."""
    metric: Literal["AI_TOPS", "FP4_TFLOPS", "FP32_TFLOPS"]
    attribute: str
    value: str | None
    number: float
    unit: str
    mode: str | None
    basis: BasisOut
    spec: SpecOut


class ProductSummary(BaseModel):
    product_id: str
    name: str
    category: Category | Literal["unknown"]
    category_basis: str
    device_type: str | None
    manufacturer: str | None
    platform: str | None
    module_family: str | None
    product_line: str | None
    lifecycle: str | None
    datasheet: str
    pages: int
    flag_count: int
    key_specs: list[SpecOut]
    figures: list[FigureOut]
