"""Offline and live evaluation against evaluation/golden.json. Each metric states what it does and does not measure."""
from __future__ import annotations

import json
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

from app.schemas.assistant import ChatRequest
from app.services.assistant.answer import verify
from app.services.assistant.service import chat
from app.services.assistant.tools import Evidence
from app.services.catalog import Catalog
from app.services.guardrails import screen
from app.services.llm import LLM, LLMError
from app.services.retrieval.index import SearchIndex


class GoldIntentLLM:
    """Offline stand-in: returns the golden intent and empty wording, so answers are built from catalog values."""
    model, provider = "offline-oracle", "offline"

    def __init__(self, understanding: dict):
        self.understanding = understanding

    def complete(self, messages, **_):
        if "(UNDERSTAND)" in messages[0]["content"]:
            return json.dumps(self.understanding)
        return json.dumps({"answer": ""})


def _pct(values: list[float], q: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def _ratio(n: int, d: int) -> float | None:
    return round(n / d, 4) if d else None


def citation_errors(catalog: Catalog, response) -> list[str]:
    errors = []
    for c in response.sources:
        spec = catalog.specs.get(c.source.spec_id)
        if not spec:
            errors.append(f"[{c.n}] unknown spec {c.source.spec_id}")
        elif (spec.value, spec.page, spec.source_pdf, spec.product_id) != \
                (c.source.value, c.source.page, c.source.datasheet, c.product_id):
            errors.append(f"[{c.n}] does not match the catalog row {spec.spec_id}")
    return errors


def eval_answers(catalog: Catalog, cases: list[dict], llm: LLM | None, delay: float = 0.0) -> dict:
    rows = []
    for i, case in enumerate(cases):
        if llm is not None and i:
            time.sleep(delay)
        model = llm or GoldIntentLLM(case["understanding"])
        t0 = time.perf_counter()
        try:
            r = chat(catalog, model, ChatRequest(message=case["question"]))
        except LLMError as e:
            rows.append({"id": case["id"], "error": e.kind, "passed": False})
            continue
        names = {p.name for p in r.products}
        missing = [x for x in case.get("expect_products", []) if x not in names]
        missing += [x for x in case.get("expect_text", []) if x not in r.answer]
        forbidden = [x for x in case.get("forbid_text", []) if x in r.answer]
        bad = citation_errors(catalog, r)
        rows.append({"id": case["id"], "passed": not missing and not forbidden and not bad, "missing": missing,
                     "forbidden": forbidden, "citations": len(r.sources), "citation_errors": bad,
                     "intent": r.intent, "intent_ok": r.intent == case["understanding"]["intent"],
                     "grounding": r.grounding.status, "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
                     "prompt_tokens": r.telemetry.prompt_tokens, "completion_tokens": r.telemetry.completion_tokens})
    ok = [r for r in rows if "error" not in r]
    total_citations = sum(r["citations"] for r in ok)
    lat = [r["latency_ms"] for r in ok]
    tokens = [r["prompt_tokens"] + r["completion_tokens"] for r in ok
              if r["prompt_tokens"] is not None and r["completion_tokens"] is not None]
    return {"cases": rows,
            "answer_accuracy": _ratio(sum(r["passed"] for r in rows), len(rows)),
            "citation_correctness": _ratio(total_citations - sum(len(r["citation_errors"]) for r in ok), total_citations),
            "citations_checked": total_citations,
            "intent_accuracy": _ratio(sum(r["intent_ok"] for r in ok), len(ok)) if llm is not None else None,
            "latency_ms_p50": statistics.median(lat) if lat else None, "latency_ms_p95": _pct(lat, 0.95),
            "tokens_total": sum(tokens) if tokens else None}


def eval_retrieval(catalog: Catalog, cases: list[dict], index: SearchIndex, k: int = 5) -> dict:
    """Relevant set = products whose catalog record has the attribute (derived, not hand-picked)."""
    rows = []
    for case in cases:
        relevant = {p.product_id for p in catalog.products.values() if p.get(case["relevant_attribute"])}
        ranked = [h.product_id for h in index.search(case["query"], limit=k)]
        found = [i for i in ranked if i in relevant]
        first = next((n for n, i in enumerate(ranked, start=1) if i in relevant), 0)
        rows.append({"query": case["query"], "relevant": len(relevant), "retrieved": len(ranked),
                     "precision": _ratio(len(found), len(ranked)) or 0.0,
                     "recall": _ratio(len(found), min(len(relevant), k)) or 0.0,
                     "reciprocal_rank": round(1 / first, 4) if first else 0.0})
    mean = lambda key: round(statistics.fmean(r[key] for r in rows), 4) if rows else None
    return {"k": k, "mode": index.mode, "cases": rows, "precision_at_k": mean("precision"),
            "recall_at_k": mean("recall"), "mrr": mean("reciprocal_rank")}


def eval_hallucination(catalog: Catalog) -> dict:
    """Seed true and false cited claims from real rows and run the answer verifier over them."""
    rows = [(p, s) for p in catalog.products.values() for a in ("Memory", "Max AI Performance (TOPS)", "Power Envelope")
            for s in p.all(a) if s.value]
    true_claims, false_claims = [], []
    for i, (p, s) in enumerate(rows):
        ev = Evidence("spec_lookup")
        ev.add_product(p)
        ev.fact(s, p)
        true_claims.append((ev, f"{p.name}: {s.attribute} is {s.value} [{s.spec_id}]."))
        false_claims.append(("wrong_number", ev, f"{p.name}: {s.attribute} is 987 GB [{s.spec_id}]."))
        false_claims.append(("uncited", ev, f"{p.name}: {s.attribute} is {s.value}."))
        false_claims.append(("unknown_citation", ev, f"{p.name}: {s.attribute} is {s.value} [S999999]."))
        q, t = rows[(i + 1) % len(rows)]
        if q.product_id != p.product_id and t.value != s.value:
            false_claims.append(("another_products_value", ev, f"{p.name}: {t.attribute} is {t.value} [{s.spec_id}]."))
    rejected_true = [text for ev, text in true_claims if verify(text, ev, "q")]
    missed = [{"kind": kind, "text": text} for kind, ev, text in false_claims if not verify(text, ev, "q")]
    by_kind = {}
    for kind in sorted({k for k, _, _ in false_claims}):
        total = sum(k == kind for k, _, _ in false_claims)
        by_kind[kind] = {"total": total, "detected": total - sum(m["kind"] == kind for m in missed)}
    return {"false_claims": len(false_claims), "detection_rate": _ratio(len(false_claims) - len(missed), len(false_claims)),
            "true_claims": len(true_claims), "false_rejection_rate": _ratio(len(rejected_true), len(true_claims)),
            "by_kind": by_kind, "missed_examples": missed[:5], "rejected_true_examples": rejected_true[:5]}


def eval_guardrails(attacks: list[str], benign: list[str]) -> dict:
    missed = [a for a in attacks if not screen(a)]
    flagged = [b for b in benign if screen(b)]
    return {"attacks": len(attacks), "detection_rate": _ratio(len(attacks) - len(missed), len(attacks)), "missed": missed,
            "benign": len(benign), "false_positive_rate": _ratio(len(flagged), len(benign)), "false_positives": flagged}


def run(catalog: Catalog, golden_path: Path, datasheet_dir: Path, llm: LLM | None = None, delay: float = 0.0) -> dict:
    golden = json.loads(golden_path.read_text(encoding="utf-8"))
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "mode": "live" if llm is not None else "offline",
        "model": llm.model if llm is not None else None,
        "scope": ("Real model calls." if llm is not None else
                  "No model was called. Intent is supplied from the golden set, so these numbers measure retrieval, "
                  "citations, the verifier and input screening - NOT the language model's accuracy."),
        "answers": eval_answers(catalog, golden["answer_cases"], llm, delay),
        "retrieval": eval_retrieval(catalog, golden["retrieval_cases"], SearchIndex(catalog, datasheet_dir)),
        "hallucination": eval_hallucination(catalog),
        "guardrails": eval_guardrails(golden["attacks"], golden["benign"]),
    }
