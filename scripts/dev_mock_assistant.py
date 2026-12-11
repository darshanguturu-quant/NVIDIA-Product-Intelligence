"""DEVELOPMENT ONLY - runs the real backend with a *scripted fake LLM* instead of Groq.

Use it to exercise the chat UI without a Groq key or credits. Deterministic endpoints (catalog, compare,
recommend ...) are the real services; only the LLM is faked. Never use this for demos of real AI behaviour.

    python scripts/dev_mock_assistant.py            # serves http://127.0.0.1:8001
    cd frontend && set VITE_BACKEND_URL=http://127.0.0.1:8001 && npm run dev

Special questions: containing "RATELIMIT" -> rate-limit error; "TIMEOUT" -> timeout error.
"""
import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import uvicorn  # noqa: E402

from app.main import app  # noqa: E402
from app.services.llm import LLMError  # noqa: E402

SCRIPT = [  # (substring of question, understanding JSON)
    ("highest ai performance", {"intent": "rank", "requirements": {"category": ["module"], "platform": "Jetson"}, "rank_by": ["ai_tops", "fp4_tflops"]}),
    ("compare jetson orin nx", {"intent": "compare", "product_names": ["Jetson Orin NX 16GB", "AGX Orin 64GB"]}),
    ("below -20", {"intent": "filter", "requirements": {"min_temp_c_lt": -20}}),
    ("gmsl", {"intent": "recommend", "requirements": {"category": ["system"], "min_gmsl_inputs": 4}}),
    ("price", {"intent": "spec_lookup", "product_names": ["Jetson AGX Orin 64GB"], "attribute": "price"}),
    ("32 gb", {"intent": "recommend", "requirements": {"category": ["module"], "min_ram_gb": 32, "max_power_w": 40}}),
    ("orin nano", {"intent": "compare", "product_names": ["Orin Nano", "Jetson Orin NX 16GB"]}),
]


class MockLLM:
    model = "MOCK-LLM (dev only)"

    def complete(self, messages, *, json_mode=True, max_tokens=1500):
        if "(UNDERSTAND)" in messages[0]["content"]:
            q = messages[1]["content"].split("Current user question:\n")[1].split("\n\nReturn only")[0]
            if "RATELIMIT" in q:
                raise LLMError("rate_limited", "Groq rate limit reached (free tier).", 8)
            if "TIMEOUT" in q:
                raise LLMError("timeout", "Groq did not respond in time.")
            for key, u in SCRIPT:
                if key in q.lower():
                    return json.dumps(u)
            return json.dumps({"intent": "out_of_scope"})
        ev = json.loads(messages[1]["content"].split("EVIDENCE_JSON:\n")[1].split("\n\nWrite")[0])
        head = ev["headline"]
        import re
        bare = head
        for name in {f["product"] for f in ev["facts"]} | set(ev["product_status"]):
            bare = bare.replace(name, "")
        lead = head if not re.search(r"\d", bare) else "The cited catalog values answer the question."
        lines = [f"**Answer** {lead}", "", "**Key specifications**"]
        for f in ev["facts"][:10]:
            st = ev["product_status"].get(f["product"], "CONFIRMED")
            tail = "" if st == "CONFIRMED" else " (not a confirmed match; could not be verified)"
            lines.append(f"- {f['product']}: {f['attribute']} = {f['value']} [{f['id']}]{tail}")
        return json.dumps({"answer": "\n".join(lines)})

    def list_models(self):
        return ["MOCK-LLM (dev only)"]


_orig = app.router.lifespan_context


@asynccontextmanager
async def _lifespan(a):
    async with _orig(a):  # real startup (loads the catalog) ...
        a.state.llm = MockLLM()  # ... then swap in the fake LLM
        yield


app.router.lifespan_context = _lifespan


if __name__ == "__main__":
    print("*** MOCK LLM - development only. Not Groq. ***")
    uvicorn.run(app, host="127.0.0.1", port=8001)
