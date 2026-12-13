"""Usage events and their aggregation. Only what was actually recorded is reported - nothing is sampled or seeded."""
from __future__ import annotations

import json
import logging
import re
import statistics
from collections import Counter
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.core.db import connect, now
from app.schemas.assistant import ChatResponse
from app.services.catalog import Catalog

log = logging.getLogger(__name__)
CORE_ATTRIBUTES = {                      # label -> catalog attributes that satisfy it
    "Memory": ("Memory",), "Power": ("Power Envelope", "Max Power Consumption"),
    "AI performance (TOPS)": ("Max AI Performance (TOPS)",), "Module family": ("Compute Module Families",),
    "Form factor / dimensions": ("Form Factor", "Dimensions"), "Operating temperature": ("Min Operating Temp (device)",),
}


def record(org_id: str, kind: str, **data) -> None:
    """Best effort: analytics must never break a user request."""
    s = get_settings()
    if not s.analytics_enabled:
        return
    if "question" in data:
        data["question"] = data["question"][:300] if s.analytics_store_questions else None
    try:
        with connect() as c:
            c.execute("INSERT INTO events (org_id, ts, kind, data) VALUES (?,?,?,?)",
                      (org_id, now(), kind, json.dumps(data, ensure_ascii=False)))
    except Exception:
        log.exception("could not record %s event", kind)


def record_chat(org_id: str, question: str, r: ChatResponse) -> None:
    t = r.telemetry
    answered = None if r.clarification or r.intent == "blocked" else bool(r.sources)
    record(org_id, "chat", question=question, intent=r.intent, route=r.route, grounding=r.grounding.status,
           confidence=r.confidence.level if r.confidence else None, answered=answered,
           products=[p.product_id for p in r.products][:10], model=r.model if t and t.llm_calls else None,
           total_ms=t.total_ms if t else None, llm_calls=t.llm_calls if t else 0, llm_errors=t.llm_errors if t else 0,
           prompt_tokens=t.prompt_tokens if t else None, completion_tokens=t.completion_tokens if t else None)


def _percentile(values: list[int], q: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def _catalog_stats(catalog: Catalog) -> dict:
    products = list(catalog.products.values())
    fields = [{"field": label, "products": sum(any(p.value(a) for a in attrs) for p in products)}
              for label, attrs in CORE_ATTRIBUTES.items()]
    total = len(products) * len(CORE_ATTRIBUTES)
    return {"products": len(products), "datasheets": len({p.source_pdf for p in products if p.source_pdf}),
            "specifications": catalog.spec_count, "completeness_fields": fields,
            "completeness": round(sum(f["products"] for f in fields) / total, 4) if total else None,
            "completeness_note": "Share of products listing each core field. Some categories legitimately omit some."}


def summary(org_id: str, catalog: Catalog, days: int = 30) -> dict:
    s = get_settings()
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")
    cutoff = (datetime.now(timezone.utc) - timedelta(days=s.analytics_retention_days)).isoformat(timespec="seconds")
    with connect() as c:
        c.execute("DELETE FROM events WHERE ts < ?", (cutoff,))
        rows = c.execute("SELECT ts, kind, data FROM events WHERE org_id=? AND ts>=? ORDER BY id", (org_id, since)).fetchall()
    events = [(r["ts"], r["kind"], json.loads(r["data"])) for r in rows]
    chats = [(ts, d) for ts, kind, d in events if kind == "chat"]

    referenced = Counter(i for _, _, d in events for i in d.get("products", []))
    names = {i: p.name for i, p in catalog.products.items()}
    questions: Counter = Counter()
    wording: dict[str, str] = {}
    for _, d in chats:
        if d.get("question"):
            key = re.sub(r"[^a-z0-9]+", " ", d["question"].lower()).strip()
            questions[key] += 1
            wording.setdefault(key, d["question"])

    models: dict[str, dict] = {}
    for _, d in chats:
        if not d.get("model"):
            continue
        m = models.setdefault(d["model"], {"model": d["model"], "requests": 0, "calls": 0, "errors": 0,
                                           "prompt_tokens": None, "completion_tokens": None})
        m["requests"] += 1
        m["calls"] += d.get("llm_calls") or 0
        m["errors"] += d.get("llm_errors") or 0
        for k in ("prompt_tokens", "completion_tokens"):
            if d.get(k) is not None:
                m[k] = (m[k] or 0) + d[k]

    latencies = [d["total_ms"] for _, d in chats if d.get("total_ms") is not None]
    return {
        "days": days,
        "catalog": _catalog_stats(catalog),
        "activity": {k: sum(kind == k for _, kind, _ in events)
                     for k in ("chat", "search", "compare", "recommend", "product_view")},
        "daily": [{"date": day, "events": n} for day, n in sorted(Counter(ts[:10] for ts, _, _ in events).items())],
        "top_products": [{"product_id": i, "name": names.get(i, i), "count": n} for i, n in referenced.most_common(10)],
        "common_questions": [{"question": wording[k], "count": n} for k, n in questions.most_common(10)],
        "unanswered": [{"ts": ts, "question": d.get("question"), "intent": d["intent"]}
                       for ts, d in reversed(chats) if d.get("answered") is False][:20],
        "blocked": sum(d.get("intent") == "blocked" for _, d in chats),
        "grounding": dict(Counter(d["grounding"] for _, d in chats)),
        "confidence": dict(Counter(d["confidence"] for _, d in chats if d.get("confidence"))),
        "latency_ms": {"count": len(latencies), "p50": statistics.median(latencies) if latencies else None,
                       "p95": _percentile(latencies, 0.95)},
        "models": sorted(models.values(), key=lambda m: -m["requests"]),
        "errors": dict(Counter(d["code"] for _, kind, d in events if kind == "chat_error")),
        "questions_stored": s.analytics_store_questions,
    }
