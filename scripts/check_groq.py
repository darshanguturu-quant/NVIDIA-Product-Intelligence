"""Verify the Groq key and that GROQ_MODEL is available (reads backend/.env; never prints the key).

    python scripts/check_groq.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.core.config import get_settings  # noqa: E402
from app.services.llm import LLMError, NullLLM, build_llm  # noqa: E402

s = get_settings()
llm = build_llm(s)
if isinstance(llm, NullLLM):
    sys.exit("GROQ_API_KEY is not set in backend/.env (copy backend/.env.example to backend/.env and add your key).")
try:
    models = llm.list_models()
except LLMError as e:
    sys.exit(f"Could not list models: {e.message}")
print(f"Configured model: {llm.model} -> {'AVAILABLE' if llm.model in models else 'NOT AVAILABLE'}")
print("Models on your account:", ", ".join(models))
if llm.model in models:
    try:
        out = llm.complete([{"role": "user", "content": 'Reply with the JSON {"ok": true}'}], max_tokens=50)
        print("Test call OK:", out.strip()[:80])
    except LLMError as e:
        sys.exit(f"Test call failed ({e.kind}): {e.message}")
