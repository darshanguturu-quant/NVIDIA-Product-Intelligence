"""Regenerate frontend test fixtures.

  frontend/src/test/fixtures/real/      responses of the REAL deterministic backend endpoints
  frontend/src/test/fixtures/mock-llm/  assistant responses produced with the SCRIPTED FAKE LLM (not Groq)

    python scripts/gen_frontend_fixtures.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from dev_mock_assistant import MockLLM  # noqa: E402

OUT = ROOT / "frontend" / "src" / "test" / "fixtures"
(OUT / "real").mkdir(parents=True, exist_ok=True)
(OUT / "mock-llm").mkdir(parents=True, exist_ok=True)


def dump(kind, name, data, expect_error=False):
    if not expect_error and isinstance(data, dict) and "error" in data:
        raise SystemExit(f"fixture {kind}/{name} is an error response: {data['error']}")
    (OUT / kind / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


with TestClient(app) as c:
    g = lambda u, **k: c.get(u, **k).json()
    dump("real", "meta", g("/api/meta/filters"))
    dump("real", "products_all", g("/api/products", params={"limit": 100}))
    dump("real", "products_temp", g("/api/products", params={"min_temp_c_lte": -21}))
    dump("real", "products_none", g("/api/products", params={"min_temp_c_lte": -99}))
    dump("real", "product_agx32", g("/api/products/NVIDIA_Jetson_AGX_Orin_32GB"))
    dump("real", "compare_nx_64", c.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Orin_NX_16GB", "NVIDIA_Jetson_AGX_Orin_64GB"]}).json())
    dump("real", "compare_mixed", c.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Xavier_NX_16GB", "Seeed_Studio_reComputer_Industrial_J2012"]}).json())
    dump("real", "recommend_gmsl", c.post("/api/recommend", json={"requirements": {"category": ["system"], "min_gmsl_inputs": 4}, "limit": 4}).json())
    dump("real", "error_product_not_found", c.get("/api/products/ghost").json(), expect_error=True)
    app.state.llm = MockLLM()
    ask = lambda q: c.post("/api/assistant/chat", json={"message": q}).json()
    dump("mock-llm", "chat_rank", ask("Which NVIDIA Jetson module offers the highest AI performance?"))
    dump("mock-llm", "chat_compare", ask("Compare Jetson Orin NX 16GB and AGX Orin 64GB"))
    dump("mock-llm", "chat_price", ask("What is the price of Jetson AGX Orin 64GB?"))
    dump("mock-llm", "chat_clarify", ask("compare orin nano and orin nx"))
    dump("mock-llm", "chat_recommend", ask("industrial system with four GMSL2 cameras"))
    dump("mock-llm", "status_ready", g("/api/assistant/status"))
print("fixtures written to", OUT)
