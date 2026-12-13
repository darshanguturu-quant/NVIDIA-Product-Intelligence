from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ProductSummary, SourceRef


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    history: list[ChatTurn] = Field([], max_length=10, description="Previous turns (oldest first) for follow-ups")


class Citation(BaseModel):
    n: int = Field(description="Footnote number used as [n] in the answer")
    product_id: str
    product_name: str
    source: SourceRef


class ClarificationOption(BaseModel):
    product_id: str
    name: str


class Clarification(BaseModel):
    question: str
    options: list[ClarificationOption] = []


class Grounding(BaseModel):
    status: Literal["verified", "template_fallback", "deterministic"] = Field(
        description="verified = LLM wording passed numeric/citation/status checks; template_fallback = LLM wording "
                    "rejected, answer built directly from catalog values; deterministic = no LLM wording needed")
    checks: list[str] = []
    attempts: int = 0


class Telemetry(BaseModel):
    """Measured for this request. Token counts are null when the provider did not report them."""
    provider: str
    llm_calls: int
    llm_errors: int = 0
    llm_ms: int
    total_ms: int
    prompt_tokens: int | None = None
    completion_tokens: int | None = None


class Confidence(BaseModel):
    """Derived from verification result, statuses, flags and citations - not a model-reported score."""
    level: Literal["high", "medium", "low", "not_applicable"]
    reasons: list[str] = []


class ChatResponse(BaseModel):
    answer: str = Field(description="Markdown: answer with [n] citations, then Limitations and Sources")
    intent: str
    products: list[ProductSummary] = []
    product_statuses: dict[str, Literal["CONFIRMED", "UNVERIFIED", "NOT_MET"]] = Field({}, description="product_id -> status for filter/recommend answers; products absent from this map carry no requirement")
    sources: list[Citation] = []
    limitations: list[str] = []
    grounding: Grounding
    clarification: Clarification | None = None
    understanding: dict = {}
    trace: list[str] = []
    model: str | None = None
    telemetry: Telemetry | None = None
    confidence: Confidence | None = None
    follow_ups: list[str] = []
    route: str = Field("catalog", description="catalog | requirements | compatibility | retrieval | guardrail")


class AssistantStatus(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    configured: bool
    provider: str = "groq"
    model: str
    model_available: bool | None = Field(None, description="null when it could not be checked")
    available_models: list[str] = []
    message: str
