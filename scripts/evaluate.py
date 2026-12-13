"""Run the evaluation suite.   python scripts/evaluate.py            (offline, free)
                               python scripts/evaluate.py --live     (calls the configured model; uses quota)
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.core.config import get_settings  # noqa: E402
from app.services.catalog import Catalog  # noqa: E402
from app.services.evaluation import run  # noqa: E402
from app.services.llm import NullLLM, build_llm  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--live", action="store_true")
ap.add_argument("--delay", type=float, default=35.0, help="seconds between live questions (free-tier rate limits)")
a = ap.parse_args()
s = get_settings()
llm = build_llm(s) if a.live else None
if isinstance(llm, NullLLM):
    sys.exit("--live needs a configured model provider (see backend/.env.example).")
report = run(Catalog.load(s.catalog_file), ROOT / "evaluation" / "golden.json", s.datasheet_folder, llm, a.delay)
out = ROOT / "evaluation" / f"latest_{report['mode']}.json"
out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
for section in ("answers", "retrieval", "hallucination", "guardrails"):
    print(section, {k: v for k, v in report[section].items() if not isinstance(v, (list, dict))})
print("wrote", out.relative_to(ROOT))
