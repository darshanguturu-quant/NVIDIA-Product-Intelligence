from __future__ import annotations

from app.schemas.assistant import ChatRequest, ChatResponse, Grounding
from app.services import presenters as pr
from app.services.assistant import answer as ans
from app.services.assistant.tools import gather
from app.services.assistant.understand import understand
from app.services.catalog import Catalog
from app.services.llm import LLM


def chat(catalog: Catalog, llm: LLM, req: ChatRequest) -> ChatResponse:
    """question -> Groq understanding -> deterministic services -> evidence -> Groq wording -> verification."""
    trace = []
    u, qs, problem = understand(llm, req)
    trace.append(f"understand: intent={u.intent}" + (f" (invalid: {problem})" if problem else ""))
    base = dict(understanding=u.model_dump(exclude_none=True), model=llm.model)
    if problem:
        return ChatResponse(answer="I couldn't turn that into a catalog query. Could you rephrase, for example by naming "
                            "a product or a requirement (memory, power, temperature, connectivity)?",
                            intent="unclear", grounding=Grounding(status="deterministic", checks=["understanding_invalid"]),
                            trace=trace, **base)
    ev = gather(catalog, u, qs)
    trace.append(f"retrieve: {ev.intent} -> {len(ev.facts)} catalog facts")
    if ev.direct_reply is not None:
        return ChatResponse(answer=ev.direct_reply, intent=ev.intent, clarification=ev.clarification,
                            grounding=Grounding(status="deterministic", checks=["no_llm_wording_needed"]),
                            trace=trace, **base)
    text, problems, attempts = ans.generate(llm, ev, req.message)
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
    return ChatResponse(answer=final, intent=ev.intent, products=[pr.summary(p) for p in ev.products],
                        sources=cites, limitations=limits, grounding=g, trace=trace, **base)
