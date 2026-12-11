"""Run the five demo questions against the RUNNING backend with the REAL Groq API and record what actually happens.

    python scripts/live_demo.py                  # backend on http://127.0.0.1:8000, 35 s between questions
    python scripts/live_demo.py --burst 12       # additionally fire 12 rapid requests to observe real rate limiting

Refuses to run (exit 2) unless Groq is configured and the configured model is confirmed available, so a mock or an
unconfigured backend can never produce a "live" result file. Output: docs/live_demo_results.{json,md}.
`--allow-mock --out <path>` exists only to self-test this harness against scripts/dev_mock_assistant.py; those files are
stamped MOCK.
"""
import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

QUESTIONS = [
    ("Product lookup", "Which NVIDIA Jetson module offers the highest AI performance?"),
    ("Product comparison", "Compare Jetson Orin NX 16GB and AGX Orin 64GB"),
    ("Technical filtering", "Which products operate below -20°C?"),
    ("Product recommendation", "Recommend an industrial edge AI system supporting four GMSL2 camera inputs"),
    ("Unanswerable query", "What is the price of Jetson AGX Orin 64GB?"),
]


def ask(c: httpx.Client, q: str) -> dict:
    t = time.perf_counter()
    try:
        r = c.post("/api/assistant/chat", json={"message": q, "history": []}, timeout=240)
        body = r.json()
        status = r.status_code
        retry_header = r.headers.get("retry-after")
    except Exception as e:  # network failure talking to OUR backend
        return {"question": q, "http_status": None, "seconds": round(time.perf_counter() - t, 2), "transport_error": repr(e)}
    out = {"question": q, "http_status": status, "seconds": round(time.perf_counter() - t, 2)}
    if status == 200:
        out.update(intent=body["intent"], model=body["model"], grounding=body["grounding"], answer=body["answer"],
                   sources=[{"n": s["n"], "product": s["product_name"], **s["source"]} for s in body["sources"]],
                   limitations=body["limitations"], products=[p["product_id"] for p in body["products"]],
                   clarification=body["clarification"], trace=body["trace"], understanding=body["understanding"])
    else:
        out.update(error=body.get("error"), retry_after_header=retry_header)
    return out


def md(results: dict) -> str:
    L = [f"# Live demo results{' - MOCK LLM (harness self-test, NOT Groq)' if results['mock'] else ''}", "",
         f"- Run at: {results['run_at']}", f"- Model: `{results['model']}`", f"- Backend: {results['base']}", ""]
    for i, r in enumerate(results["queries"], 1):
        L += [f"## {i}. {r['category']}: {r['question']}", "", f"- HTTP {r['http_status']} in **{r['seconds']} s**"]
        if "error" in r or "transport_error" in r:
            L += [f"- FAILURE: `{r.get('error') or r.get('transport_error')}`", ""]
            continue
        g = r["grounding"]
        L += [f"- Intent: `{r['intent']}` | grounding: `{g['status']}` (attempts {g['attempts']}) | checks: {g['checks']}",
              f"- Understanding: `{json.dumps(r['understanding'], ensure_ascii=False)}`", "", "**Answer (exact):**", "", "~~~~text",
              r["answer"], "~~~~", "", "**Citations:**", ""]
        L += [f"- [{s['n']}] {s['datasheet']}, page {s['page']} - {s['attribute']}: {s['value']}" for s in r["sources"]] or ["- none"]
        L += ["", "**Limitations:**", ""] + ([f"- {x}" for x in r["limitations"]] or ["- none"]) + [""]
    if results.get("burst"):
        b = results["burst"]
        L += ["## Rate-limit probe", "", f"- {b['requests']} rapid requests -> statuses {b['statuses']}",
              f"- First 429 at request #{b['first_429_at']}, retry_after_seconds={b['retry_after_seconds']}" if b["first_429_at"] else "- No 429 observed in this burst."]
    return "\n".join(L) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8000")
    ap.add_argument("--delay", type=float, default=35.0, help="seconds between questions (8 s hit real 429s on the free tier)")
    ap.add_argument("--burst", type=int, default=0, help="also fire N rapid requests to observe rate limiting")
    ap.add_argument("--allow-mock", action="store_true")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "docs" / "live_demo_results"))
    a = ap.parse_args()
    c = httpx.Client(base_url=a.base)
    try:
        st = c.get("/api/assistant/status", timeout=30).json()
    except Exception as e:
        print(f"Backend not reachable at {a.base}: {e}")
        return 2
    mock = "MOCK" in st["model"].upper()
    if not st["configured"] or st["model_available"] is not True or (mock and not a.allow_mock):
        print("REFUSING to record live results:", st["message"], f"(configured={st['configured']}, model={st['model']}, "
              f"available={st['model_available']}). Put GROQ_API_KEY in backend/.env, restart the backend, run check_groq.py.")
        return 2
    results = {"run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "base": a.base, "model": st["model"],
               "mock": mock, "queries": []}
    for i, (cat, q) in enumerate(QUESTIONS):
        if i:
            time.sleep(a.delay)
        r = {"category": cat, **ask(c, q)}
        results["queries"].append(r)
        print(f"[{r['http_status']}] {r['seconds']:>6}s  {cat}: {r.get('grounding', {}).get('status') or r.get('error', {}).get('code')}")
    if a.burst:
        statuses, first, retry = [], None, None
        for i in range(a.burst):
            r = ask(c, "How much memory does the Jetson Nano have?")
            statuses.append(r["http_status"])
            if r["http_status"] == 429 and first is None:
                first, retry = i + 1, (r.get("error") or {}).get("details", {}).get("retry_after_seconds")
        results["burst"] = {"requests": a.burst, "statuses": statuses, "first_429_at": first, "retry_after_seconds": retry}
        print("burst statuses:", statuses)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.with_suffix(".json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    out.with_suffix(".md").write_text(md(results), encoding="utf-8")
    print("wrote", out.with_suffix(".md"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
