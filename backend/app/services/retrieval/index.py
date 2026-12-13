"""Per-catalog search index: one document per product plus datasheet page passages, fused with reciprocal rank."""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from pathlib import Path

from app.models.domain import Product, Spec
from app.services.catalog import Catalog
from app.services.retrieval.bm25 import BM25, expand
from app.services.retrieval.embeddings import Embedder, load_embedder

log = logging.getLogger(__name__)
RRF_K = 60
MIN_SEMANTIC = 0.30        # cosine similarity below this is not treated as a match
CHUNK, OVERLAP = 700, 100


@dataclass(frozen=True)
class Passage:
    product_id: str
    datasheet: str
    page: int
    text: str
    origin: str  # "catalog" (product record) | "datasheet" (PDF page text)


@dataclass
class Hit:
    product_id: str
    score: float
    matched_by: list[str]
    passages: list[Passage]
    specs: list[Spec]


def _product_text(p: Product) -> str:
    rows = " ".join(f"{s.attribute}: {s.value}." for s in p.specs if s.value)
    return f"{p.name}. {p.category.replace('_', ' ')}. {rows} {p.summary.value if p.summary else ''}"


def _pdf_passages(p: Product, folder: Path) -> list[Passage]:
    path = folder / p.source_pdf
    if not p.source_pdf or not path.is_file():
        return []
    try:
        import fitz
        out = []
        with fitz.open(path) as doc:
            for n, page in enumerate(doc, start=1):
                text = " ".join(page.get_text().split())
                for start in range(0, len(text), CHUNK - OVERLAP):
                    out.append(Passage(p.product_id, p.source_pdf, n, f"{p.name}: {text[start:start + CHUNK]}", "datasheet"))
        return out
    except Exception as e:
        log.warning("Could not read %s for passage search: %s", path.name, e)
        return []


class SearchIndex:
    def __init__(self, catalog: Catalog, datasheet_dir: Path, embedder: Embedder | None = None):
        self.catalog, self.embedder = catalog, embedder
        self.passages: list[Passage] = []
        for p in catalog.products.values():
            self.passages.append(Passage(p.product_id, p.source_pdf, 1, _product_text(p), "catalog"))
            self.passages.extend(_pdf_passages(p, datasheet_dir))
        self.bm25 = BM25([x.text for x in self.passages])
        self._vectors: list[list[float]] | None = None
        self._lock = threading.Lock()
        self._warming = False

    def warm_in_background(self, mode: str) -> None:
        """Load the model and embed the passages off the request path; keyword search serves until then."""
        if mode.strip().lower() == "off" or self.embedder or self._warming:
            return
        self._warming = True

        def work():
            try:
                embedder = load_embedder(mode)
                if embedder:
                    self._vectors = embedder.encode([x.text for x in self.passages])
                    self.embedder = embedder      # set last: searches switch to hybrid only when vectors exist
            except Exception:
                log.exception("semantic index warm-up failed; keyword search continues")

        threading.Thread(target=work, daemon=True).start()

    @property
    def mode(self) -> str:
        return "keyword+semantic" if self.embedder else "keyword"

    def _semantic(self, query: str) -> list[float]:
        if not self.embedder:
            return []
        with self._lock:
            if self._vectors is None:
                self._vectors = self.embedder.encode([x.text for x in self.passages])
        q = self.embedder.encode([query])[0]
        return [sum(a * b for a, b in zip(q, v)) for v in self._vectors]

    def search(self, query: str, limit: int = 8) -> list[Hit]:
        q_terms = expand(query)
        if not q_terms or not self.passages:
            return []
        fused: dict[int, float] = {}
        by: dict[int, set[str]] = {}
        for label, scores, floor in (("keyword", self.bm25.scores(q_terms), 0.0), ("semantic", self._semantic(query), MIN_SEMANTIC)):
            ranked = sorted((i for i, s in enumerate(scores) if s > floor), key=lambda i: -scores[i])[:30]
            for rank, i in enumerate(ranked, start=1):
                fused[i] = fused.get(i, 0.0) + 1.0 / (RRF_K + rank)
                by.setdefault(i, set()).add(label)
        hits: dict[str, Hit] = {}
        for i in sorted(fused, key=lambda i: -fused[i]):
            pas = self.passages[i]
            h = hits.get(pas.product_id)
            if h is None:
                h = hits[pas.product_id] = Hit(pas.product_id, fused[i], [], [], [])
            h.matched_by = sorted(set(h.matched_by) | by[i])
            if pas.origin == "datasheet" and len(h.passages) < 2:
                h.passages.append(pas)
        out = sorted(hits.values(), key=lambda h: (-h.score, h.product_id))[:limit]
        wanted = set(q_terms)
        for h in out:
            scored = [(len(wanted & set(expand(f"{s.attribute} {s.value}"))), s) for s in self.catalog.products[h.product_id].specs]
            h.specs = [s for n, s in sorted(scored, key=lambda t: -t[0]) if n][:4]
        return out


def get_index(catalog: Catalog, datasheet_dir: Path, embeddings: str = "off") -> SearchIndex:
    """One index per loaded catalog object (a republished catalog is a new object, so it is re-indexed)."""
    cached = getattr(catalog, "_search_index", None)
    if cached is None:
        cached = catalog._search_index = SearchIndex(catalog, datasheet_dir)
    cached.warm_in_background(embeddings)
    return cached
