"""Optional local embeddings (sentence-transformers). Absent library or model -> keyword search only."""
from __future__ import annotations

import logging
from functools import lru_cache
from typing import Protocol

log = logging.getLogger(__name__)
DEFAULT_MODEL = "sentence-transformers/all-MiniLM-L6-v2"


class Embedder(Protocol):
    name: str

    def encode(self, texts: list[str]) -> list[list[float]]: ...


class _SentenceTransformerEmbedder:
    def __init__(self, model_name: str):
        from sentence_transformers import SentenceTransformer  # optional, heavy: imported only when enabled
        self.name = model_name
        self._model = SentenceTransformer(model_name, local_files_only=True)  # never downloads on a request

    def encode(self, texts):
        return self._model.encode(texts, normalize_embeddings=True, show_progress_bar=False).tolist()


@lru_cache(maxsize=2)
def load_embedder(mode: str, model_name: str = DEFAULT_MODEL) -> Embedder | None:
    """mode: 'off' | 'auto' (use the model only if library and cached weights are present)."""
    if mode.strip().lower() == "off":
        return None
    try:
        return _SentenceTransformerEmbedder(model_name)
    except Exception as e:  # not installed / not cached: degrade, and say why
        log.warning("Semantic search disabled (%s: %s); using keyword search.", type(e).__name__, e)
        return None
