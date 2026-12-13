"""Deterministic PDF extraction, reusing scripts/build_catalog.py unchanged. No model is ever called here."""
from __future__ import annotations

import importlib.util
import threading
from functools import lru_cache

from app.core.config import PROJECT_ROOT
from app.services.guardrails import screen

MAX_PAGES = 50
PDF_LOCK = threading.Lock()      # PyMuPDF is not thread-safe


@lru_cache
def builder():
    spec = importlib.util.spec_from_file_location("build_catalog", PROJECT_ROOT / "scripts" / "build_catalog.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def extract(path, filename: str) -> dict:
    """Extraction result with `problems` (empty = usable). Every row keeps its page number."""
    b = builder()
    try:
        with PDF_LOCK:
            with b.fitz.open(path) as doc:
                if doc.needs_pass:
                    return _failed(filename, "the PDF is password protected")
                if len(doc) > MAX_PAGES:
                    return _failed(filename, f"the PDF has more than {MAX_PAGES} pages")
            p = b.extract_pdf(path)
    except Exception as e:  # damaged or hostile file: report it, never crash the worker
        return _failed(filename, f"the PDF could not be read ({type(e).__name__})")
    p["file"], p["pid"] = filename, b.slug(filename)
    texts = [p["title"], p["summary"], *(f"{attr}: {val}" for _, _, attr, val in p["rows"])]
    suspicious = sorted({rule for t in texts for rule in screen(t)})
    if suspicious:
        p["problems"].append(f"the document contains instruction-like text ({', '.join(suspicious)}); review it manually")
    if not p["problems"]:
        p["flags"] = b.detect_flags(p)
    return p


def _failed(filename: str, problem: str) -> dict:
    return {"file": filename, "pid": builder().slug(filename), "pages": 0, "title": "", "summary": "", "rows": [],
            "problems": [problem]}
