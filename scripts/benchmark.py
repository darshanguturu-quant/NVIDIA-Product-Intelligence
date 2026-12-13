"""Measure backend latency in-process (no network, no model calls).   python scripts/benchmark.py"""
import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
os.environ["APP_DATA_DIR"] = tempfile.mkdtemp(prefix="fde-bench-")     # never touch real data
os.environ.setdefault("EMBEDDINGS", "off")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.services.catalog import Catalog  # noqa: E402
from app.services.retrieval.index import SearchIndex  # noqa: E402

N = 100


def timed(fn, n=N):
    out = []
    for _ in range(n):
        t = time.perf_counter()
        fn()
        out.append((time.perf_counter() - t) * 1000)
    out.sort()
    return {"p50_ms": round(statistics.median(out), 1), "p95_ms": round(out[int(0.95 * (n - 1))], 1), "runs": n}


s = get_settings()
report = {"catalog_load": timed(lambda: Catalog.load(s.catalog_file), 5)}
catalog = Catalog.load(s.catalog_file)
report["search_index_build"] = timed(lambda: SearchIndex(catalog, s.datasheet_folder), 3)
with TestClient(app) as c:
    def call(method, url, **kw):
        def run():
            assert c.request(method, url, **kw).status_code == 200, url
        return run
    call("POST", "/api/search/hybrid", json={"query": "warm up"})()
    for name, fn in {
        "GET /api/products": call("GET", "/api/products?limit=100"),
        "GET /api/products/{id}": call("GET", "/api/products/NVIDIA_Jetson_Nano"),
        "POST /api/search/hybrid": call("POST", "/api/search/hybrid", json={"query": "rugged system with PoE"}),
        "POST /api/compare": call("POST", "/api/compare", json={"product_ids": ["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2"]}),
        "POST /api/recommend": call("POST", "/api/recommend", json={"requirements": {"min_ram_gb": 8}}),
        "chat: compatibility (no model)": call("POST", "/api/assistant/chat", json={"message": "Which systems are compatible with Jetson Nano?"}),
    }.items():
        report[name] = timed(fn)
print(json.dumps(report, indent=2))
