from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.schemas.common import FlagOut, ProductSummary, SourceRef, SpecOut
from app.schemas.query import QuerySpec

Status = Literal["MET", "NOT_MET", "UNVERIFIED"]


class CriterionOut(BaseModel):
    requirement: str = Field(description="Requirement key, e.g. min_ram_gb")
    label: str
    status: Status
    detail: str = Field(description="Deterministic explanation citing the catalog value")
    evidence: list[SpecOut] = []
    caveats: list[str] = []
    flag_ids: list[str] = []


class ProductDetail(ProductSummary):
    summary: SpecOut | None
    specs: list[SpecOut]
    flags: list[FlagOut]


class UnverifiedItem(BaseModel):
    product_id: str
    name: str
    requirements: list[str]


class ProductList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[ProductSummary]
    unverified: list[UnverifiedItem] = Field([], description="Products excluded only because the catalog cannot "
                                             "confirm a requirement (never silently dropped)")
    criteria: dict[str, list[CriterionOut]] = Field({}, description="Per-product criterion results when filters used")


class SearchHit(BaseModel):
    product: ProductSummary
    score: float
    matches: list[SpecOut]
    matched_fields: list[str]


class SearchResponse(BaseModel):
    query: str
    total: int
    hits: list[SearchHit]


class SourcesResponse(BaseModel):
    product_id: str
    datasheet: str
    count: int
    sources: list[SourceRef]


class HybridSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=300)
    requirements: QuerySpec | None = None
    limit: int = Field(8, ge=1, le=20)


class PassageOut(BaseModel):
    datasheet: str
    page: int
    text: str


class HybridHit(BaseModel):
    product: ProductSummary
    score: float
    matched_by: list[Literal["keyword", "semantic"]]
    matches: list[SpecOut]
    passages: list[PassageOut]
    unverified: list[str] = Field([], description="Requirements the catalog cannot confirm for this product")


class HybridSearchResponse(BaseModel):
    query: str
    mode: str = Field(description="keyword | keyword+semantic")
    hits: list[HybridHit]
    excluded_by_requirements: int = 0


class CompatibilityRequest(BaseModel):
    product_id: str = Field(max_length=120)
    requirements: QuerySpec


class CompatibilityResponse(BaseModel):
    product_id: str
    overall: Literal["COMPATIBLE", "INCOMPATIBLE", "UNVERIFIED"]
    criteria: list[CriterionOut]


class ModulePairResponse(BaseModel):
    verdict: Literal["LISTED", "SAME_FAMILY_UNCONFIRMED", "NOT_STATED", "UNVERIFIABLE", "NOT_A_PAIR"]
    summary: str
    evidence: list[SpecOut]


class CompareRequest(BaseModel):
    product_ids: list[Annotated[str, Field(max_length=120)]] = Field(min_length=2, max_length=6)
    attributes: list[Annotated[str, Field(max_length=120)]] | None = Field(None, max_length=50, description="Restrict to these attribute names")
    differences_only: bool = False


class CompareCell(BaseModel):
    product_id: str
    present: bool
    value: str | None = Field(description="null = not in catalog (never assumed)")
    source: SourceRef | None
    flag_ids: list[str] = []


class CompareRow(BaseModel):
    spec_type: str
    attribute: str
    cells: list[CompareCell]
    differs: bool
    directly_comparable: bool
    comparability_note: str | None = None
    higher_is_better: bool = Field(False, description="True only for capability attributes (performance, memory, cores); "
                                   "false for power, temperature, weight, dimensions ... where larger is not 'better'")
    highest_product_ids: list[str] = Field([], description="Largest numeric value among comparable cells; only set when "
                                           "higher_is_better (never for power/temperature/etc.)")


class CompareResponse(BaseModel):
    products: list[ProductSummary]
    rows: list[CompareRow]
    warnings: list[str]
    flags: list[FlagOut]


class RecommendRequest(BaseModel):
    requirements: QuerySpec
    limit: int = Field(5, ge=1, le=20)
    include_partial: bool = Field(True, description="Also return products that miss some requirement")


class Recommendation(BaseModel):
    rank: int
    product: ProductSummary
    fit: Literal["FULL_MATCH", "MATCH_PENDING_VERIFICATION", "PARTIAL_MATCH"]
    met: list[CriterionOut]
    not_met: list[CriterionOut]
    unverified: list[CriterionOut]
    caveats: list[str]
    explanation: str


class RecommendResponse(BaseModel):
    requirements_applied: list[str]
    recommendations: list[Recommendation]
    evaluated: int
    notes: list[str]
