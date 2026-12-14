# Performance

Measured on 2026-12-14 with `python scripts/benchmark.py` on a Windows laptop: in-process requests (no network),
20-product catalog, keyword search, **no model calls**. Treat them as a baseline, not a capacity figure; no load
or concurrency test was run.

| Operation | p50 | p95 |
|---|---|---|
| Catalog load | 52 ms | 54 ms |
| Search index build | 53 ms | 53 ms |
| `GET /api/products` | 3.6 ms | 4.5 ms |
| `GET /api/products/{id}` | 8.6 ms | 10.8 ms |
| `POST /api/search/hybrid` | 10.2 ms | 13.5 ms |
| `POST /api/compare` | 9.0 ms | 22.1 ms |
| `POST /api/recommend` | 29 ms | 46 ms |
| Assistant, compatibility route | 23 ms | 45 ms |

Detail, compare, recommend and assistant figures include writing an analytics event to SQLite.

**Semantic search (optional, one manual run, CPU):** model load 47 s cold and first search with embedding 10 s;
later searches about 50 ms. This is why warm-up runs in the background and search stays keyword-only meanwhile.

**Connection delay (fixed).** On a network where IPv6 does not work, the first model call waited about 42 s; provider
connections now try IPv4 first. Observed afterwards on the same machine: 0.2 to 4.3 s per question, excluding rate-limit waits.

**Model-backed answers** are dominated by the provider. The last recorded live timings are in the README; they
predate these platform changes.

**Frontend build:** main bundle 320 KB (98 KB gzipped), up from 290 KB. Admin, architecture (Mermaid) and 3D code
load only on their own pages.

**Scale limits to address first:** catalogs are held in memory per organization; search scores every passage
in Python; embeddings are recomputed after a restart. PostgreSQL and a vector index become worthwhile well
beyond the current size.
