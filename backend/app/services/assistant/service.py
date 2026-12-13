from __future__ import annotations

import time
from typing import Callable

from app.schemas.assistant import ChatRequest, ChatResponse, Grounding, Telemetry
from app.services import presenters as pr
from app.services.assistant import answer as ans
from app.services.assistant.tools import gather
from app.services.assistant.understand import understand
from app.services.catalog import Catalog
from app.services.llm import LLM, MeteredLLM, track_usage


Stage = Callable[[str, str, str], None]  # (stage, "start"|"done", detail)


def chat(catalog: Catalog, llm: LLM, req: ChatRequest, on_stage: Stage | None = None) -> ChatResponse:
    """Run the pipeline and attach the measured model usage and latency."""
    t0 = time.perf_counter()
    with track_usage() as u:
        res = _pipeline(catalog, MeteredLLM(llm), req, on_stage)
    res.telemetry = Telemetry(provider=getattr(llm, "provider", "custom"), llm_calls=u.calls, llm_errors=u.errors,
                              llm_ms=round(u.llm_ms), total_ms=round((time.perf_counter() - t0) * 1000),
                              prompt_tokens=u.prompt_tokens, completion_tokens=u.completion_tokens)
    return res


def _pipeline(catalog: Catalog, llm: LLM, req: ChatRequest, on_stage: Stage | None) -> ChatResponse:
    """question -> Groq understanding -> deterministic services -> evidence -> Groq wording -> verification."""
    trace = []
    emit = on_stage or (lambda *_: None)
    emit("understand", "start", "Understanding your question")
    u, qs, problem = understand(llm, req)
    emit("understand", "done", u.intent)
    trace.append(f"understand: intent={u.intent}" + (f" (invalid: {problem})" if problem else ""))
    base = dict(understanding=u.model_dump(exclude_none=True), model=llm.model)
    if problem:
        return ChatResponse(answer="I couldn't turn that into a catalog query. Could you rephrase, for example by naming "
                            "a product or a requirement (memory, power, temperature, connectivity)?",
                            intent="unclear", grounding=Grounding(status="deterministic", checks=["understanding_invalid"]),
                            trace=trace, **base)
    emit("retrieve", "start", "Searching the catalog")
    ev = gather(catalog, u, qs)
    emit("retrieve", "done", f"{len(ev.facts)} catalog facts")
    trace.append(f"retrieve: {ev.intent} -> {len(ev.facts)} catalog facts")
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
