from __future__ import annotations

import json
import queue
import threading

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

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


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/chat/stream", summary="Same as /chat, streamed as server-sent events (pipeline stages, then the result)")
def chat_stream(body: ChatRequest, catalog: Catalog = Depends(get_catalog), llm: LLM = Depends(get_llm)):
    """Events: `stage` {stage, status, detail} as each pipeline step runs; then exactly one `result` (the ChatResponse)
    or `error` {status, error}. The answer text is only sent after it has been verified against the catalog, so unverified
    model tokens are never streamed to the client."""
    q: queue.Queue = queue.Queue()

    def work():
        try:
            res = run_chat(catalog, llm, body, on_stage=lambda s, st, d: q.put(("stage", {"stage": s, "status": st, "detail": d})))
            q.put(("result", res.model_dump(mode="json")))
        except LLMError as e:
            status, code = _HTTP.get(e.kind, (503, "LLM_ERROR"))
            q.put(("error", {"status": status, "error": {"code": code, "message": e.message, "details": {
                "retry_after_seconds": e.retry_after, "deterministic_endpoints": ["/api/products", "/api/compare", "/api/recommend", "/api/search"]}}}))
        except Exception:  # never leave the client hanging
            q.put(("error", {"status": 500, "error": {"code": "INTERNAL_ERROR", "message": "The assistant failed unexpectedly."}}))
        q.put(None)

    threading.Thread(target=work, daemon=True).start()

    def gen():
        while (item := q.get()) is not None:
            yield _sse(*item)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
