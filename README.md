# NVIDIA Marketplace AI Assistant

AI-powered product assistant for NVIDIA Jetson and IGX products (Rapidflare FDE assignment).

- `frontend/` — React + TypeScript + Vite + Tailwind
- `backend/` — FastAPI + Pydantic REST API
- `data/` — `nvidia_product_catalog.xlsx` (source of truth)
- `datasheets/` — original 20 PDFs (local only, not committed)
- `tests/` — backend tests

Status: workspace scaffold. Catalog, backend, AI and frontend are built in later phases.

## Grounding rules
The Excel catalog is the only source of specifications. Units, precision formats (INT8/FP4/FP32), sparse/dense and base/Super modes are preserved; module and system specs are never mixed; missing values are reported as unavailable.

## Catalog (`data/nvidia_product_catalog.xlsx`)
Built deterministically (no AI calls) from the 20 PDFs: `python scripts/build_catalog.py`.
Validate with `python -m pytest tests/test_catalog.py`.

Sheets: `Products`, `Specifications` (one row per spec with source PDF + page), `Flags`
(conflicts/ambiguities, referenced from spec rows by `flag_ids`), `Extraction_Log`.

Notes for consumers: NVIDIA module "Module Max TTP/Junction Temperature" is a thermal limit, not an
operating-ambient range, and NVIDIA module datasheets give no minimum operating temperature.

## Backend (FastAPI)
Deterministic REST API over the Excel catalog (no LLM calls in this phase). Every spec is returned
verbatim with `{datasheet, page, attribute, value}`; INT8 TOPS / FP4 TFLOPS / FP32 TFLOPS, sparse/dense and
Base/Super figures are never merged; modules, kits and complete systems are kept separate (`category`).

**Setup & run** (from the project root; Python 3.11+):
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # optional; defaults point at ../data and ../datasheets
uvicorn app.main:app --reload --port 8000
```
Interactive docs: http://localhost:8000/docs - health: http://localhost:8000/api/health

**Tests** (project root, with the venv active): `python -m pytest`

| Endpoint | Purpose |
|---|---|
| `GET /api/products` | List, filter, sort, paginate. Filters: `category`, `platform`, `manufacturer`, `lifecycle`, `ai_metric`+`min/max_ai_performance`(+`ai_precision`,`ai_sparsity`), `mode`, `min/max_ram_gb`, `max_power_w`, `min_temp_c_lt/lte`, `max_temp_c_gte`, `features`, `cellular`, `min_gmsl_inputs`, `min_mipi_inputs`, `min_ethernet_ports`, `q`, `sort`, `order`, `include_unverified` |
| `GET /api/products/{id}` | Full detail: all specs, derived performance figures with stated basis, flags |
| `GET /api/products/{id}/sources[?attribute=]` | Datasheet file, page, attribute, value for every spec |
| `GET /api/specs/{spec_id}` | One spec with its source |
| `GET /api/datasheets/{id}` | The original PDF (open with `#page=N`) |
| `GET /api/search?q=` | Name / manufacturer / platform / spec search |
| `POST /api/compare`, `GET /api/compare?ids=a,b` | 2-6 products side by side; per-row `differs` and `directly_comparable` |
| `POST /api/recommend` | Structured requirements -> ranked products with met / not met / unverified criteria |
| `GET /api/flags`, `GET /api/meta/filters`, `GET /api/health` | Ingestion flags, valid filter values, status |

Behaviour to know: filters return only products whose requirement is **confirmed**; products the catalog
cannot verify (e.g. no operating temperature for NVIDIA modules, no GMSL row) are listed under `unverified`,
never silently accepted or rejected. Errors use `{"error": {"code", "message", "details"}}` (404 unknown id,
422 unsupported/invalid filter).

## AI assistant (Groq)
`POST /api/assistant/chat` answers natural-language questions. Architecture:

```
question -> Groq (intent + structured requirements, JSON only; never answers)
         -> existing deterministic services (search / filter / rank / compare / recommend) over the Excel catalog
         -> evidence = catalog facts with ids, statuses (CONFIRMED / UNVERIFIED / NOT_MET) and backend warnings
         -> Groq (phrases the answer from the evidence only)
         -> backend verification (every cited id exists, every number appears in the evidence,
            unverified products never presented as matches) -> numbered citations + Limitations + Sources
```
If verification fails twice the answer is rebuilt directly from catalog values (`grounding.status = template_fallback`).
If Groq is unavailable the endpoint returns a structured error (`LLM_RATE_LIMITED` 429, `LLM_TIMEOUT` 504,
`LLM_NOT_CONFIGURED` / `LLM_UNREACHABLE` / `LLM_AUTH_FAILED` / `LLM_MODEL_UNAVAILABLE` 503) and never an invented answer;
all other endpoints keep working.

**Setup**
1. Create a free key at https://console.groq.com/keys.
2. `copy backend\.env.example backend\.env` and set `GROQ_API_KEY=...` (`.env` is git-ignored; the key never reaches the frontend).
3. Check the model: `python scripts/check_groq.py` (or `GET /api/assistant/status`). `GROQ_MODEL` defaults to
   `openai/gpt-oss-120b`. Groq's docs list `llama-3.3-70b-versatile` / `llama-3.1-8b-instant` as both production and
   shut down (08/16/26), so confirm what your account offers and set `GROQ_MODEL` accordingly (e.g. `openai/gpt-oss-20b`).
4. Free-tier limits are small (a few thousand tokens/minute); each question makes two Groq calls. A 429 is returned
   with `retry_after_seconds`.

Request: `{"message": "...", "history": [{"role": "user", "content": "..."}]}`. Response includes `answer`
(markdown with `[n]` citations, **Limitations**, **Sources**), `intent`, `products`, `sources` (datasheet file + page +
attribute + value), `limitations`, `grounding`, `clarification` and a `trace`. Tests mock Groq and use no credits.
