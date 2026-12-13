from __future__ import annotations

import time
from pathlib import Path
from typing import Callable

from app.core.config import get_settings

from app.schemas.assistant import ChatRequest, ChatResponse, Grounding, Telemetry
from app.services import presenters as pr
from app.services.assistant import answer as ans
from app.services.assistant.confidence import assess
from app.services.assistant.followups import suggest, with_context
from app.services.assistant.requirements import requirement_evidence
from app.services.assistant.router import classify, compatibility_evidence, retrieval_evidence
from app.services.assistant.tools import gather
from app.services.assistant.understand import understand
from app.services.accounts import AssistantSettings
from app.services.catalog import Catalog
from app.services.guardrails import REFUSAL, sanitize_history, screen
from app.services.llm import LLM, ContextLLM, MeteredLLM, track_usage
from app.services.retrieval.index import get_index


Stage = Callable[[str, str, str], None]  # (stage, "start"|"done", detail)


def chat(catalog: Catalog, llm: LLM, req: ChatRequest, on_stage: Stage | None = None,
         datasheet_dir: Path | None = None, assistant: AssistantSettings | None = None) -> ChatResponse:
    """Run the pipeline and attach the measured model usage and latency."""
    t0 = time.perf_counter()
    with track_usage() as u:
        model = MeteredLLM(llm)
        if assistant and (assistant.name or assistant.scope_note):
            model = ContextLLM(model, "DEPLOYMENT CONTEXT (set by the catalog owner; where the instructions above mention "
                               "NVIDIA Jetson/IGX, apply them to this catalog instead): "
                               f"{assistant.name} {assistant.scope_note}".strip())
        res = _pipeline(catalog, model, req, on_stage, datasheet_dir or get_settings().datasheet_folder)
    if assistant and assistant.out_of_scope_reply and res.intent == "out_of_scope":
        res.answer = assistant.out_of_scope_reply
    res.confidence = assess(res)
    res.follow_ups = suggest(res.intent, [catalog.products[p.product_id] for p in res.products])
    res.telemetry = Telemetry(provider=getattr(llm, "provider", "custom"), llm_calls=u.calls, llm_errors=u.errors,
                              llm_ms=round(u.llm_ms), total_ms=round((time.perf_counter() - t0) * 1000),
                              prompt_tokens=u.prompt_tokens, completion_tokens=u.completion_tokens)
    return res


def _deterministic(catalog: Catalog, ev, route: str, trace: list[str], base: dict) -> ChatResponse:
    """Answer built by backend rules from catalog values (no model wording)."""
    if ev.direct_reply is not None:
        return ChatResponse(answer=ev.direct_reply, intent=ev.intent, clarification=ev.clarification, route=route,
                            grounding=Grounding(status="deterministic", checks=["no_llm_wording_needed"]), trace=trace, **base)
    final, cites, limits = ans.compose(ans.template(ev), ev)
    by_name = {p.name: p.product_id for p in ev.products}
    return ChatResponse(answer=final, intent=ev.intent, products=[pr.summary(p) for p in ev.products], route=route,
                        product_statuses={by_name[n]: s for n, s in ev.statuses.items() if n in by_name},
                        sources=cites, limitations=limits, trace=trace,
                        grounding=Grounding(status="deterministic", checks=["built_from_catalog_values"]), **base)


def _pipeline(catalog: Catalog, llm: LLM, req: ChatRequest, on_stage: Stage | None, datasheet_dir: Path) -> ChatResponse:
    """question -> Groq understanding -> deterministic services -> evidence -> Groq wording -> verification."""
    trace = []
    emit = on_stage or (lambda *_: None)
    findings = screen(req.message)
    if findings:
        return ChatResponse(answer=REFUSAL, intent="blocked", route="guardrail", model=llm.model,
                            grounding=Grounding(status="deterministic", checks=[f"input_blocked:{f}" for f in findings]),
                            trace=["guardrail: request refused before any model call"])
    history, dropped = sanitize_history(req.history)
    if dropped:
        req = req.model_copy(update={"history": history})
    found = requirement_evidence(catalog, req.message, req.history)
    if found is not None:
        ev, text, understanding = found
        emit("retrieve", "start", "Checking each requirement against the catalog")
        emit("retrieve", "done", f"{len(ev.facts)} catalog facts")
        base = dict(understanding=understanding, model=llm.model)
        trace = ["route: requirements (no model call)"]
        if ev.direct_reply is not None:
            return _deterministic(catalog, ev, "requirements", trace, base)
        final, cites, limits = ans.compose(text, ev)
        by_name = {p.name: p.product_id for p in ev.products}
        return ChatResponse(answer=final, intent=ev.intent, products=[pr.summary(p) for p in ev.products], route="requirements",
                            product_statuses={by_name[n]: s for n, s in ev.statuses.items()}, sources=cites, limitations=limits,
                            grounding=Grounding(status="deterministic", checks=["built_from_catalog_values"]), trace=trace, **base)
    if classify(req.message) == "compatibility":
        ev = compatibility_evidence(catalog, req.message)
        if ev is not None:
            emit("retrieve", "start", "Checking compatibility in the catalog")
            emit("retrieve", "done", f"{len(ev.facts)} catalog facts")
            return _deterministic(catalog, ev, "compatibility", ["route: compatibility (no model call)"], {"model": llm.model})
    emit("understand", "start", "Understanding your question")
    u, qs, problem = understand(llm, req)
    emit("understand", "done", u.intent)
    trace.append(f"understand: intent={u.intent}" + (f" (invalid: {problem})" if problem else ""))
    base = dict(understanding=u.model_dump(exclude_none=True), model=llm.model)
    if dropped:
        trace.append(f"guardrail: {dropped} suspicious history turn(s) removed")
    if problem:
        return ChatResponse(answer="I couldn't turn that into a catalog query. Could you rephrase, for example by naming "
                            "a product or a requirement (memory, power, temperature, connectivity)?",
                            intent="unclear", grounding=Grounding(status="deterministic", checks=["understanding_invalid"]),
                            trace=trace, **base)
    u, context = with_context(catalog, u, req)
    if context:
        trace.append(context)
        base["understanding"] = u.model_dump(exclude_none=True)
    emit("retrieve", "start", "Searching the catalog")
    ev = gather(catalog, u, qs)
    emit("retrieve", "done", f"{len(ev.facts)} catalog facts")
    trace.append(f"retrieve: {ev.intent} -> {len(ev.facts)} catalog facts")
    if ev.direct_reply is not None and ev.clarification is None and ev.intent in ("recommend", "filter"):
        index = get_index(catalog, datasheet_dir, get_settings().embeddings)
        found = retrieval_evidence(index, req.message, ev.intent)
        if found is not None:
            trace.append(f"retrieve: no structured requirement -> {index.mode} search")
            return _deterministic(catalog, found, "retrieval", trace, base)
    if ev.direct_reply is not None:
        return ChatResponse(answer=ev.direct_reply, intent=ev.intent, clarification=ev.clarification,
                            grounding=Grounding(status="deterministic", checks=["no_llm_wording_needed"]),
                            trace=trace, **base)
    emit("write", "start", "Writing the answer from catalog evidence")
    text, problems, attempts = ans.generate(llm, ev, req.message)
    emit("write", "done", f"{attempts} attempt(s)")
    emit("verify", "done", "passed" if text is not None else "fell back to catalog values")
    trace.append(f"generate: attempts={attempts}")
    if text is None:
        trace.append("verify: failed -> deterministic template (" + "; ".join(problems) + ")")
        text = ans.template(ev)
        g = Grounding(status="template_fallback", checks=problems, attempts=attempts)
    else:
        trace.append("verify: passed")
        g = Grounding(status="verified", checks=["citations_resolve", "numbers_in_evidence", "unverified_not_presented_as_match"],
                      attempts=attempts)
    final, cites, limits = ans.compose(text, ev)
    by_name = {p.name: p.product_id for p in ev.products}
    statuses = {by_name[n]: st for n, st in ev.statuses.items() if n in by_name}
    return ChatResponse(answer=final, intent=ev.intent, products=[pr.summary(p) for p in ev.products], product_statuses=statuses,
                        sources=cites, limitations=limits, grounding=g, trace=trace, **base)
