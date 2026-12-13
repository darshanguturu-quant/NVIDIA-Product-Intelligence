from __future__ import annotations

import json
import logging
import math
import queue
import threading

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from app.api.deps import Principal, get_principal, get_tenant
from app.core.config import get_settings
from app.core.db import data_dir
from app.core.errors import ApiError
from app.schemas.assistant import AssistantStatus, ChatRequest, ChatResponse
from app.services.assistant.service import chat as run_chat
from app.services import analytics
from app.services.accounts import AssistantSettings, organization
from app.services.tenancy import Tenant
from app.services.llm import LLM, LLMError, NullLLM

router = APIRouter(prefix="/assistant", tags=["assistant"])
log = logging.getLogger(__name__)
_SLOTS = threading.BoundedSemaphore(4)   # each question can start up to ~6 Groq calls; bound the work one client can queue up

_HTTP = {"not_configured": (503, "LLM_NOT_CONFIGURED"), "rate_limited": (429, "LLM_RATE_LIMITED"),
         "timeout": (504, "LLM_TIMEOUT"), "unreachable": (503, "LLM_UNREACHABLE"), "auth": (503, "LLM_AUTH_FAILED"),
         "model_unavailable": (503, "LLM_MODEL_UNAVAILABLE"), "service_error": (503, "LLM_SERVICE_ERROR"),
         "bad_output": (502, "LLM_BAD_OUTPUT")}


def get_llm(request: Request) -> LLM:
    return request.app.state.llm


def get_assistant_settings(tenant: Tenant = Depends(get_tenant)) -> AssistantSettings:
    """Stored settings; the default organization without any keeps the built-in behaviour."""
    if tenant.org_id == get_settings().default_org and not (data_dir() / "app.db").exists():
        return AssistantSettings()
    org = organization(tenant.org_id)
    return org["assistant"] if org else AssistantSettings()


def _llm_api_error(e: LLMError) -> ApiError:
    status, code = _HTTP.get(e.kind, (503, "LLM_ERROR"))
    headers = {"Retry-After": str(max(1, math.ceil(e.retry_after)))} if e.retry_after else None
    return ApiError(status, code, e.message, {"retry_after_seconds": e.retry_after,
                                              "deterministic_endpoints": ["/api/products", "/api/compare", "/api/recommend", "/api/search"]}, headers)


_BUSY = ApiError(429, "ASSISTANT_BUSY", "The assistant is already handling several questions. Please retry in a few seconds.",
                 {"retry_after_seconds": 3}, {"Retry-After": "3"})


@router.post("/chat", response_model=ChatResponse, summary="Ask a natural-language product question")
def chat(body: ChatRequest, tenant: Tenant = Depends(get_tenant), llm: LLM = Depends(get_llm),
         assistant: AssistantSettings = Depends(get_assistant_settings)):
    """Groq interprets the question; every fact comes from the deterministic catalog services and is cited by
    datasheet file and page. If Groq is unavailable this returns a structured error - no answer is invented.
    The deterministic endpoints (/api/products, /api/compare, /api/recommend ...) keep working."""
    if not _SLOTS.acquire(blocking=False):
        raise _BUSY
    try:
        res = run_chat(tenant.catalog, llm, body, datasheet_dir=tenant.datasheet_dir, assistant=assistant)
        analytics.record_chat(tenant.org_id, body.message, res)
        return res
    except LLMError as e:
        analytics.record(tenant.org_id, "chat_error", code=_llm_api_error(e).code, question=body.message)
        raise _llm_api_error(e) from e
    finally:
        _SLOTS.release()


@router.get("/status", response_model=AssistantStatus, summary="Is Groq configured and is the model available?")
def status(llm: LLM = Depends(get_llm), _: Principal = Depends(get_principal)):
    if isinstance(llm, NullLLM):
        return AssistantStatus(configured=False, provider=get_settings().llm_provider, model=get_settings().groq_model, model_available=None,
                               message="GROQ_API_KEY is not set in backend/.env; the assistant is disabled. "
                                       "Product, search, compare and recommend endpoints are unaffected.")
    provider = getattr(llm, "provider", "custom")
    try:
        models = llm.list_models()
    except LLMError as e:
        return AssistantStatus(configured=True, provider=provider, model=llm.model, model_available=None, message=e.message)
    ok = llm.model in models
    return AssistantStatus(configured=True, provider=provider, model=llm.model, model_available=ok, available_models=models,
                           message="Model is available." if ok else
                           f"Model '{llm.model}' is not in your Groq model list; set GROQ_MODEL to one of available_models.")


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/chat/stream", summary="Same as /chat, streamed as server-sent events (pipeline stages, then the result)")
def chat_stream(body: ChatRequest, tenant: Tenant = Depends(get_tenant), llm: LLM = Depends(get_llm),
                assistant: AssistantSettings = Depends(get_assistant_settings)):
    """Events: `stage` {stage, status, detail} as each pipeline step runs; then exactly one `result` (the ChatResponse)
    or `error` {status, error}. The answer text is only sent after it has been verified against the catalog, so unverified
    model tokens are never streamed to the client."""
    q: queue.Queue = queue.Queue()

    def work():
        if not _SLOTS.acquire(blocking=False):
            q.put(("error", {"status": 429, "error": {"code": "ASSISTANT_BUSY", "message": _BUSY.message, "details": _BUSY.details}}))
            q.put(None)
            return
        try:
            res = run_chat(tenant.catalog, llm, body, datasheet_dir=tenant.datasheet_dir, assistant=assistant,
                           on_stage=lambda s, st, d: q.put(("stage", {"stage": s, "status": st, "detail": d})))
            analytics.record_chat(tenant.org_id, body.message, res)
            q.put(("result", res.model_dump(mode="json")))
        except LLMError as e:
            ae = _llm_api_error(e)
            analytics.record(tenant.org_id, "chat_error", code=ae.code, question=body.message)
            q.put(("error", {"status": ae.status, "error": {"code": ae.code, "message": ae.message, "details": ae.details}}))
        except Exception:  # never leave the client hanging, and never swallow the cause silently
            log.exception("assistant stream failed")
            analytics.record(tenant.org_id, "chat_error", code="INTERNAL_ERROR", question=body.message)
            q.put(("error", {"status": 500, "error": {"code": "INTERNAL_ERROR", "message": "The assistant failed unexpectedly."}}))
        finally:
            _SLOTS.release()
        q.put(None)

    threading.Thread(target=work, daemon=True).start()

    def gen():
        while (item := q.get()) is not None:
            yield _sse(*item)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
