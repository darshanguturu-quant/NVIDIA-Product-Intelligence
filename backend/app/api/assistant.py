from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from app.api.deps import get_catalog
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.assistant import AssistantStatus, ChatRequest, ChatResponse
from app.services.assistant.service import chat as run_chat
from app.services.catalog import Catalog
from app.services.llm import LLM, LLMError, NullLLM

router = APIRouter(prefix="/assistant", tags=["assistant"])

_HTTP = {"not_configured": (503, "LLM_NOT_CONFIGURED"), "rate_limited": (429, "LLM_RATE_LIMITED"),
         "timeout": (504, "LLM_TIMEOUT"), "unreachable": (503, "LLM_UNREACHABLE"), "auth": (503, "LLM_AUTH_FAILED"),
         "model_unavailable": (503, "LLM_MODEL_UNAVAILABLE"), "service_error": (503, "LLM_SERVICE_ERROR"),
         "bad_output": (502, "LLM_BAD_OUTPUT")}


def get_llm(request: Request) -> LLM:
    return request.app.state.llm


@router.post("/chat", response_model=ChatResponse, summary="Ask a natural-language product question")
def chat(body: ChatRequest, catalog: Catalog = Depends(get_catalog), llm: LLM = Depends(get_llm)):
    """Groq interprets the question; every fact comes from the deterministic catalog services and is cited by
    datasheet file and page. If Groq is unavailable this returns a structured error - no answer is invented.
    The deterministic endpoints (/api/products, /api/compare, /api/recommend ...) keep working."""
    try:
        return run_chat(catalog, llm, body)
    except LLMError as e:
        status, code = _HTTP.get(e.kind, (503, "LLM_ERROR"))
        raise ApiError(status, code, e.message, {"retry_after_seconds": e.retry_after,
                                                 "deterministic_endpoints": ["/api/products", "/api/compare", "/api/recommend", "/api/search"]})


@router.get("/status", response_model=AssistantStatus, summary="Is Groq configured and is the model available?")
def status(llm: LLM = Depends(get_llm)):
    if isinstance(llm, NullLLM):
        return AssistantStatus(configured=False, model=get_settings().groq_model, model_available=None,
                               message="GROQ_API_KEY is not set in backend/.env; the assistant is disabled. "
                                       "Product, search, compare and recommend endpoints are unaffected.")
    try:
        models = llm.list_models()
    except LLMError as e:
        return AssistantStatus(configured=True, model=llm.model, model_available=None, message=e.message)
    ok = llm.model in models
    return AssistantStatus(configured=True, model=llm.model, model_available=ok, available_models=models,
                           message="Model is available." if ok else
                           f"Model '{llm.model}' is not in your Groq model list; set GROQ_MODEL to one of available_models.")
