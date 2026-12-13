"""Small in-memory BM25 (Okapi)."""
from __future__ import annotations

import math
from collections import Counter

from app.services.parsing import norm_text

STOP = frozenset("a an and are at be by can do does for from has have i in is it its me my need of on or product products "
                 "that the their there these this to want what which with you".split())
# Query-side expansion for wording the datasheets do not use.
SYNONYMS = {"ram": ["memory"], "camera": ["gmsl", "mipi"], "cameras": ["gmsl", "mipi", "camera"], "rugged": ["shock", "vibration"],
            "wireless": ["wifi", "bluetooth", "cellular"], "network": ["ethernet"], "cold": ["temperature"], "hot": ["temperature"]}


def terms(text: str) -> list[str]:
    out = []
    for t in norm_text(text).split():
        t = t.strip(".-/+?!,:;()")
        if t and t not in STOP:
            out.append(t)
    return out


def expand(query: str) -> list[str]:
    base = terms(query)
    return base + [s for t in base for s in SYNONYMS.get(t, [])]


class BM25:
    def __init__(self, documents: list[str], k1: float = 1.4, b: float = 0.75):
        self.k1, self.b = k1, b
        self.freqs = [Counter(terms(d)) for d in documents]
        self.lengths = [sum(f.values()) for f in self.freqs]
        self.avg = (sum(self.lengths) / len(self.lengths)) if self.lengths else 0.0
        df = Counter(t for f in self.freqs for t in f)
        n = len(documents)
        self.idf = {t: math.log(1 + (n - c + 0.5) / (c + 0.5)) for t, c in df.items()}

    def scores(self, query_terms: list[str]) -> list[float]:
        out = []
        for freq, length in zip(self.freqs, self.lengths):
            norm = self.k1 * (1 - self.b + self.b * length / (self.avg or 1))
            out.append(sum(self.idf[t] * freq[t] * (self.k1 + 1) / (freq[t] + norm) for t in set(query_terms) if t in freq))
        return out
