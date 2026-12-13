# NVIDIA Marketplace AI Assistant

AI-powered product assistant for NVIDIA Jetson and IGX products (Rapidflare FDE assignment).

- `frontend/` — React + TypeScript + Vite + Tailwind
- `backend/` — FastAPI + Pydantic REST API
- `data/` — `nvidia_product_catalog.xlsx` (source of truth)
- `datasheets/` — original 20 PDFs (local only, not committed)
- `tests/` — backend tests

Status: catalog, backend, Groq assistant and frontend are all built; see the run instructions and test status below.

## Platform features and architecture
Multi-company accounts, datasheet management, analytics, hybrid search and more are described in
**[docs/PLATFORM.md](docs/PLATFORM.md)** (setup and what is implemented, mocked or planned).
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the diagrams; [docs/LOOM_WALKTHROUGH.md](docs/LOOM_WALKTHROUGH.md) is a presentation script.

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
Deterministic REST API over the Excel catalog (only the `/api/assistant` endpoints call an LLM). Every spec is returned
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
Before checking, minus signs and typographic dashes are read as ASCII `-`, so `−25 °C` and `–25 °C` mean -25, while ranges such as `10–25 W` stay positive.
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

## Frontend (React + TypeScript + Vite + Tailwind)
Separate app in `frontend/`; it only talks to the FastAPI backend over REST/SSE (`/api`, proxied by Vite in development).
No product data is hardcoded, no business logic is duplicated, and no API keys exist in the browser (Groq is called by the backend only).

**Design system** (`src/index.css`, `tailwind.config.js`): semantic CSS-variable tokens (surface/raised/sunken, line, fg/muted/subtle,
accent, warn/danger/info) drive a light and a dark theme with one set of class names; the theme is saved in the browser, follows the OS
by default and is applied before first paint (no flash). Typography is Inter (UI) plus JetBrains Mono for every number and unit.
NVIDIA green is used for brand/interaction and "confirmed" states only; differences in comparisons are deliberately neutral blue-grey.
Motion is CSS-only (staggered entrances, hover lift, progress ring) and switches off under `prefers-reduced-motion`.
Mobile uses an app-style bottom tab bar; all pages were checked at 390 px with no horizontal overflow.

**Custom cursor** (`components/ui/CustomCursor.tsx`): deliberately minimal - a 5 px green dot (almost glued to the pointer), a 22 px ring that lags slightly, and a faint glow; no particles or trail. Links, buttons and cards give a small scale change (ring x1.3, dot x1.15); text fields turn the dot into a thin caret bar; pressing nudges the ring slightly. One `requestAnimationFrame` loop that sleeps at rest (no React re-renders while moving). Enabled only for fine-pointer hover devices (touch and hybrid-touch keep the native cursor), disabled under `prefers-reduced-motion`, never captures pointer events, keeps the native cursor until the first real mouse move, and restores it on unmount. Screenshots: `docs/screenshots/cursor-*.png`. Hero screenshots: `docs/screenshots/hero-*.png`.

**Streaming assistant.** `POST /api/assistant/chat/stream` (server-sent events) emits the real pipeline stages as they happen
(understand -> retrieve -> write -> verify) and then the final result. The UI shows these as live progress, then reveals the answer
progressively. The answer text is only sent after it has been **verified** against the catalog, so unverified model tokens are never
streamed. `POST /api/assistant/chat` (non-streaming) is unchanged and still used by the Recommend page and the live-demo script.

### Cinematic 3D hero (`/`)
A pinned, scroll-driven hero built with React Three Fiber: a stylised **edge-AI system-on-module** (SoC die, heat-spreader frame, package
substrate, BGA solder balls, LPDDR memory, flash, power passives, board-to-board connector, heat sink) that slowly rotates, tilts gently with the
mouse, and **opens into an exploded layer stack as you scroll** while the camera rises and pulls back. A "Module anatomy" legend follows the layers.
Circuit-trace lighting is subtle green emissive texture on the PCB and die (slow "breathing"), over an SVG circuit-board background with a few
slow signal pulses. The headline and both calls to action sit on a scrim and stay readable in every mode.
- **Model:** `public/models/edge-ai-module.glb` - 12 named parts, **90 KB (13 KB gzipped)**, generated reproducibly by `node scripts/gen-chip-glb.mjs`
  (geometry only; PBR materials and circuit textures are applied at runtime; the 169 BGA balls are one InstancedMesh created in code).
  No trademarks or logos are modelled. It is a generic Jetson/IGX-class layout, not a replica of a specific product.
- **Lazy loading:** three.js + R3F + the GLB are a separate chunk (876 KB, 238 KB gzipped) requested only when the hero actually runs in 3D. The main bundle
  is 290 KB (90 KB gzipped) and every other route pays nothing. The poster (`public/chip-poster.webp`, 75 KB) paints first and cross-fades into the live scene.
- **Static fallback:** `<768 px`, `prefers-reduced-motion`, coarse (touch) pointers, no WebGL, or a crashed/lost scene -> the poster, a static circuit
  background and the same copy; **no 3D code or model is downloaded** (verified by network inspection). Regenerate the poster with
  `npm run dev` then `node scripts/gen-chip-poster.mjs poster.png && python scripts/png_to_webp.py poster.png public/chip-poster.webp`.
- **Performance engineering:** all shader programs are compiled with `KHR_parallel_shader_compile` (`compileAsync`) before the first frame; rendering
  pauses when the hero is off-screen or the tab is hidden; adaptive pixel ratio (<=1.75, steps down if frames run slow); scroll writes a ref and a CSS
  variable (no React re-renders); one rAF-throttled scroll listener; 14 draw calls, ~14.9 k triangles, 9 textures.

**Measured performance** (Microsoft Edge via Playwright, 1440x900, Intel UHD Graphics integrated GPU (device 0x46A3), Windows; production build):
| Measure | Result |
|---|---|
| Frame rate, idle auto-rotation / mouse-driven / scroll sweep | **59.7 / 56-59 / 59.6 fps** (p95 frame time 17-18 ms) |
| JS heap while running | 9-18 MB |
| Render loop while the hero is off-screen | **0 frames in 1.5 s** (paused), resumes on return |
| First contentful paint (headline + poster) | ~0.36-0.41 s on a quiet machine |
| Main-thread blocking during scene start-up | ~0.3-0.4 s on a quiet machine (shader compile ~0.14 s, environment map ~0.15 s) |
| Mobile / reduced motion / <768 px | 0 three.js bytes, 0 GLB bytes, no horizontal overflow |

Honest caveats: start-up timing on this PC was **bimodal** - on busy runs the same page showed first paint at 2-4 s and 1.2-2.4 s of blocking, even before
the 3D code ran, so treat those numbers as machine noise rather than app cost. With software WebGL (SwiftShader, no GPU) the scene runs at only ~1.6 fps at
1440x900, which is why the hero is gated to non-touch devices with WebGL and falls back to the poster otherwise; a GPU-less desktop would still load the 3D
chunk. Only one integrated GPU was measured; discrete GPUs should be faster, but low-end laptops were not tested.

**Run locally** (two terminals, from the project root):
```bash
# 1) backend
cd backend && .venv\Scripts\activate && uvicorn app.main:app --reload --port 8000
# 2) frontend (Node 18+)
cd frontend
npm install
npm run dev            # http://localhost:5173
```
Other commands: `npm run build`, `npm run typecheck`, `npm test` (Vitest + Testing Library, 107 tests).
Set `VITE_BACKEND_URL` to point the dev proxy at a different backend (default `http://127.0.0.1:8000`).

| Page | Route | Backend |
|---|---|---|
| Home: cinematic 3D hero (lazy) + product areas + live catalog counts | `/` | `GET /api/health` |
| AI Assistant (streamed progress, history, citations, limitations, sources) | `/assistant` | `POST /api/assistant/chat/stream`, `GET /api/assistant/status` |
| Catalog (search, filters, sort) and product detail | `/catalog`, `/catalog/:id` | `GET /api/products`, `/api/products/{id}`, `/api/meta/filters`, `/api/datasheets/{id}` |
| Compare 2-6 products | `/compare?ids=a,b` | `GET /api/products`, `POST /api/compare` |
| Recommendations (natural language + requirement form) | `/recommend` | `POST /api/assistant/chat` (requirement extraction), `POST /api/recommend` |

If Groq is missing, rate limited or down, the assistant shows the backend's error code and message (with a retry countdown for
rate limits) and never an invented answer; Catalog, Compare and the Recommend form keep working because they use only deterministic endpoints.

**Testing without a Groq key** (development only; clearly separate from the real backend):
`python scripts/dev_mock_assistant.py` runs the real backend on port 8001 with a scripted fake LLM; start the UI against it with
`set VITE_BACKEND_URL=http://127.0.0.1:8001 && npm run dev`. Test fixtures: `frontend/src/test/fixtures/real` (real deterministic
responses) and `.../mock-llm` (fake-LLM assistant responses); regenerate with `python scripts/gen_frontend_fixtures.py`.

## Verified run instructions and integration test status
**Run everything (Windows, from the project root)**
```bash
python -m venv backend\.venv && backend\.venv\Scripts\activate && pip install -r backend/requirements.txt
copy backend\.env.example backend\.env            # then put your key in GROQ_API_KEY (file is git-ignored)
python scripts/check_groq.py                      # verifies the key AND that GROQ_MODEL is available on your account
cd backend && uvicorn app.main:app --port 8000    # terminal 1
cd frontend && npm install && npm run dev         # terminal 2 -> http://localhost:5173
```
Tests: `python -m pytest` (244 tests) and `cd frontend && npm test` (107). `pip install -r requirements-dev.txt` installs everything the suite and scripts need; the PDF-vs-catalog tests skip themselves when `datasheets/*.pdf` (git-ignored) are absent. Neither calls Groq.
Real-Groq demo recording (needs the backend running with a valid key; both refuse to record otherwise):
`python scripts/live_demo.py [--burst 12]` (API level, writes `docs/live_demo_results.{json,md}`) and
`cd frontend && npm run e2e:live` (drives the React UI, writes `docs/live_demo_ui.json` + screenshots).

### Error paths checked against the real backend
| Check | Result |
|---|---|
| Real Groq API with a deliberately invalid key | HTTP 503 `LLM_AUTH_FAILED` in 0.31 s; deterministic endpoints still HTTP 200 |
| Groq unreachable (dead `HTTPS_PROXY`) | HTTP 503 `LLM_UNREACHABLE` after 10.9 s (3 attempts); deterministic endpoints still HTTP 200 |
| No key configured | HTTP 503 `LLM_NOT_CONFIGURED`; UI shows the explanation and points to the catalog tools |

Real-Groq results are in the next section. The automated tests mock Groq and use no credits.

## Final live validation (real Groq API, `openai/gpt-oss-120b`)
Everything in this section was produced by the real Groq API and the real Excel catalog; nothing is mocked and nothing was edited by hand.
Raw outputs are committed: `docs/live_demo_results.{json,md}` (API run 3), `docs/live_demo_ui.json` + `docs/live_demo_ui-1..5.png`
(React UI run), and `docs/runs/` (other runs; the newest are in section C2). Model availability was confirmed by `scripts/check_groq.py` (the account lists
`openai/gpt-oss-120b` and `openai/gpt-oss-20b`, no Llama models) and `GET /api/assistant/status`.

### A. Five demo queries through the API (`python scripts/live_demo.py`, run 3, final code)
| Query type | HTTP | Time | Grounding | Citations | Limitations |
|---|---|---|---|---|---|
| Product lookup | 200 | 2.62 s | `verified` (attempts 2) | 4 | 8 |
| Product comparison | 200 | 4.25 s | `verified` (attempts 2) | 18 | 6 |
| Technical filtering | 200 | 1.29 s | `verified` (attempts 1) | 3 | 5 |
| Product recommendation | 200 | 0.87 s | `verified` (attempts 1) | 2 | 2 |
| Unanswerable query | 200 | 0.85 s | `verified` (attempts 1) | 0 | 1 |

All five: `verified`, **no template fallback**. Exact answers (as returned; Limitations and Sources sections omitted here, full text in `docs/live_demo_results.md`):

<details><summary><b>1. Product lookup</b> - "Which NVIDIA Jetson module offers the highest AI performance?"</summary>

```text
**Answer**
Jetson AGX Thor T5000 offers the highest AI performance, with a maximum AI performance of 1,035 TOPS [1] and the top FP4 AI performance of 2,070 TFLOPS [2].

**Key specifications**
- Max AI Performance (TOPS): 1,035 TOPS [1]
- Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS [2]

**Explanation**
The ranking lists Jetson AGX Thor T5000 as rank 1 for both AI performance (TOPS) and FP4 AI performance (TFLOPS), surpassing the next modules (Jetson T4000 at 600 TOPS [3] and Jetson AGX Orin 64GB at 275 TOPS [4]).
```

Citations: [1] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf p.1 (Max AI Performance (TOPS): 1,035 TOPS); [2] NVIDIA_Jetson_AGX_Thor_T5000_datasheet.pdf p.1 (Max FP4 AI Performance (TFLOPS): 2,070 TFLOPS); [3] NVIDIA_Jetson_T4000_datasheet.pdf p.1 (Max AI Performance (TOPS): 600 TOPS); [4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf p.1 (Max AI Performance (TOPS): 275 TOPS)

</details>

<details><summary><b>2. Product comparison</b> - "Compare Jetson Orin NX 16GB and AGX Orin 64GB"</summary>

```text
**Answer**
Jetson Orin NX 16 GB uses a lower power envelope (10–25 W) [1] and provides less AI performance (100 TOPS) [2] than Jetson AGX Orin 64 GB (15–60 W) [3] with 275 TOPS [4].

**Key specifications**
- Power envelope: 10–25 W [1] vs 15–60 W [3]
- Memory: 16 GB [5] vs 64 GB [6]
- Memory bandwidth: 102 GB/s [7] vs 204.8 GB/s [8]
- CPU cores: 8 [9] vs 12 [10]
- Tensor cores: 32 [11] vs 64 [12]
- GPU CUDA cores: 1,024 [13] vs 2,048 [14]
- Max FP32 TFLOPS: 1.88 TFLOPS [15] vs 5.3 TFLOPS [16]
- Form factor: 260-pin SO-DIMM (69.6x45mm) [17] vs 699-pin B2B (100x87mm) [18]

**Explanation**
The Orin NX module is smaller, consumes less power, and has lower compute resources across CPU, GPU, and AI performance metrics, making it suitable for edge devices with tighter power and size constraints. The AGX Orin module offers substantially higher memory, bandwidth, and processing capability for more demanding AI workloads.
```

Citations: [1] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf p.1 (Power Envelope: 10–25 W); [2] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf p.1 (Max AI Performance (TOPS): 100 TOPS); [3] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf p.1 (Power Envelope: 15–60 W); [4] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf p.1 (Max AI Performance (TOPS): 275 TOPS); [5] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf p.1 (Memory: 16 GB); [6] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf p.1 (Memory: 64 GB); [7] NVIDIA_Jetson_Orin_NX_16GB_datasheet.pdf p.1 (Memory Bandwidth (GB/s): 102); [8] NVIDIA_Jetson_AGX_Orin_64GB_datasheet.pdf p.1 (Memory Bandwidth (GB/s): 204.8) ...

</details>

<details><summary><b>3. Technical filtering</b> - "Which products operate below -20°C?"</summary>

```text
**Answer**
- AIB-MN33-S1 operates down to -25 °C [1].
- Blox - MX1010-1 operates down to -25 °C [2].
- NRU-120S operates down to -25 °C [3].

**Key specifications**
- Min Operating Temp (device): -25 °C for each product (AIB-MN33-S1 [1]; Blox - MX1010-1 [2]; NRU-120S [3]).

**Explanation**
All three confirmed products meet the requirement of operating below -20 °C, though their operating range is conditional on power mode (AIB-MN33-S1) or power mode and installed peripherals (NRU-120S).
```

Citations: [1] Aetina_AIB_MN33_S1_datasheet.pdf p.1 (Min Operating Temp (device): -25 °C); [2] AI_Blox_Blox_MX1010_1_datasheet.pdf p.1 (Min Operating Temp (device): -25 °C); [3] Neousys_NRU_120S_datasheet.pdf p.1 (Min Operating Temp (device): -25 °C)

</details>

<details><summary><b>4. Product recommendation</b> - "Recommend an industrial edge AI system supporting four GMSL2 camera inputs"</summary>

```text
**Answer**
The EAC-2100 system meets the requirement for four GMSL2 camera inputs.

**Key specifications**
- Manufacturer: Vecow [1]
- GMSL Camera Inputs: 4 [2]

**Explanation**
EAC-2100 is the only confirmed match; it is listed as a complete system and explicitly provides four GMSL camera inputs, satisfying the request. The other listed systems lack verified GMSL input information and are therefore not confirmed matches.
```

Citations: [1] Vecow_EAC_2100_datasheet.pdf p.1 (Manufacturer: Vecow); [2] Vecow_EAC_2100_datasheet.pdf p.1 (GMSL Camera Inputs: 4)

</details>

<details><summary><b>5. Unanswerable query</b> - "What is the price of Jetson AGX Orin 64GB?"</summary>

```text
**Answer** - The catalog does not provide a price for the Jetson AGX Orin 64GB.

**Key specifications** - None available for price.

**Explanation** - The catalog lists many technical attributes for this product but explicitly notes that price information is not included.
```

Citations: none (the catalog has no price, so nothing is cited)

</details>

### B. The same five questions through the React UI (`npm run e2e:live`, real Groq, Edge)
| Query type | Outcome | API time | Answer fully revealed | Grounding badge | Citation markers / sources listed |
|---|---|---|---|---|---|
| Product lookup | answer | 3.47 s | +0.73 s | Verified against catalog | 4 / 5 |
| Product comparison | answer | 5.57 s | +0.73 s | Built directly from catalog values | 2 / 26 |
| Technical filtering | answer | 2.49 s | +0.73 s | Built directly from catalog values | 4 / 5 |
| Product recommendation | answer | 1.38 s | +0.73 s | Verified against catalog | 2 / 2 |
| Unanswerable query | answer | 1.95 s | +0.72 s | Verified against catalog | 0 / 0 |

All five questions produced an answer in the interface, with working datasheet links (`/api/datasheets/<id>#page=1`) and the Limitations panel.
**Two of five (comparison, filtering) fell back to "Built directly from catalog values"** in this run: the model's wording failed the
claim-level citation check on both attempts, so the UI showed the plain catalog-value answer instead (correct values, less polished prose).
The same two questions were `verified` in the API run minutes earlier, so this is model-wording variance, not a deterministic failure.

### C. Run history and rate limits (real, free tier)
| Run | Gap between questions | HTTP per question (lookup / compare / filter / recommend / price) |
|---|---|---|
| Run 1 | 8 s | 200 / 429(429) / 429(429) / 429(429) / 200 |
| Run 2 | 35 s | 200 / 429(429) / 200 fallback / 200 / 200 |
| Run 3 (final code) | 35 s | 200 / 200 / 200 / 200 / 200 |

Real Groq `429` responses were observed in runs 1 and 2 (`retry_after` 11-23 s; the comparison question, with the largest prompt, was hit in both).
They surfaced as `LLM_RATE_LIMITED` with the retry hint, and no answer was invented. Run 2's one fallback (filtering) was replayed against Groq and showed two real defects - an uncited restatement of "-25 °C" and full-width citation brackets `【S0061】` - both fixed (strict per-sentence rule + citation normalisation). An earlier single real question had attached T4000's 1,200 FP4 TFLOPS to the citation of its 600 TOPS fact, which led to the claim-level citation rule. All have regression tests.
Other real-API error paths verified earlier: invalid key -> `LLM_AUTH_FAILED` (HTTP 503, 0.3 s), unreachable Groq -> `LLM_UNREACHABLE` (503, ~11 s).
The UI's 429 countdown/retry was tested with a mock only; it was not triggered in the live UI run.

### C2. Latest runs, after the minus-sign fix and tighter citation prompt
Raw output: `docs/runs/live_run5_dash_fix.{json,md}` and `docs/runs/live_run6_prompt_example.{json,md}`. All ten requests returned HTTP 200, 35 s apart.

| Query type | Run 5 | Run 6 |
|---|---|---|
| Product lookup | `verified` (attempts 2) | `verified` (attempts 2) |
| Product comparison | `verified` (attempts 2) | `template_fallback` |
| Technical filtering | `template_fallback` | `verified` (attempts 2) |
| Product recommendation | `verified` (attempts 1) | `verified` (attempts 1) |
| Unanswerable query | `verified` (attempts 1) | `verified` (attempts 1) |

- Each run: **4 model-written answers, 1 catalog-value fallback**, with a different question falling back. Both fallbacks were uncited summary sentences on both attempts. Wording varies between identical requests, so two runs are not a success rate.
- Run 6 added a worked citation example to the prompt. It also ran while unrelated backend work was uncommitted in the same tree (routing and retrieval in `service.py` and new modules).
- A `verified` answer can still be loose in words. In run 6 the filtering answer said the three products' ranges are conditional "on power mode and installed peripherals", but the catalog lists no condition for MX1010-1 and only power mode for AIB-MN33-S1. The check does not cover statements without figures.

### D. Frontend and tests
- Frontend: `npm test` **107 passed**, production build OK, 41-check Edge regression passed (catalog/filters/detail/compare/recommend/assistant/mobile/backend-down).
- Cursor: 27 real-browser checks passed (dot + ring only, small sizes, subtle hover scaling, input/typing/scroll/selection unaffected, touch and reduced-motion untouched, ~61 fps while moving, loop sleeps at rest).
- Backend: `python -m pytest` **244 passed** (mocked LLM; none of these call Groq).

### E. Remaining limitations
- LLM-wording variance: live runs have needed the catalog-value fallback for 0 to 3 of 5 answers; the strict verifier trades prose quality for traceability.
- Comparative wording is not verified. In API run 3 the comparison answer said the Orin NX offers "less AI performance (100 TOPS)" than the AGX Orin 64GB (275 TOPS) although the two TOPS figures have different/unstated bases; the backend flagged this in the Limitations panel, but the model's sentence did not hedge.
- The free Groq tier rate-limits aggressively (two calls per question); keep >=30 s between scripted questions. A 429 burst test (`--burst`) was not run to avoid exhausting the daily quota.
- The grounding checks verify numbers, citations and unconfirmed-product handling; they cannot judge the quality of explanatory prose.
- Two uncited figures are still accepted: `1` or `2` with any unit, and a number copied from the question (for example an uncited "It has 16 GB" after asking for at least 16 GB). The prompt asks for citations on these, but the verifier does not enforce it.
- Datasheet PDFs are not committed (git-ignored); the "Open datasheet" links work only where `datasheets/` exists next to the backend.

## Full code audit (all layers) - what was found and fixed
Three independent read-only reviewers audited the backend, the frontend app code and the 3D/cursor/tooling code; every report was checked against the
code before being acted on, and each confirmed defect now has a regression test (`tests/test_audit_regressions.py`, `frontend/src/test/audit.test.tsx`).
Highlights (all fixed):
- **Grounding verifier hardened.** A number from the question or from a product name could launder a wrong value (`"16 GB [fact: 64 GB]"` passed); units, the
  product named in a sentence, bare-newline bullets, an over-broad "hedge" list, citation-after-period and comma-grouped numbers are now handled.
  Non-text model answers are rejected instead of stringified.
- **Wrong-product substitution.** A fuzzy name match answered "Jetson Orin NX 8GB" with the 16GB module's specs; it now asks "did you mean ...?".
- **Rankings** included UNVERIFIED products, mixed Base and Super figures, and mixed modules with complete systems without saying so; now unverified
  products are excluded and reported, `mode` is honoured, Super rows are labelled, and mixed categories get an explicit limitation. Truncated comparisons say so.
- **UI honesty.** "Include unverified" showed unverified products with green "why this matched" ticks; assistant candidate lists mixed confirmed and unverified
  products and "Compare these" took them all; the recommendation form dropped constraints the assistant had extracted (and turned "below" into "at or below").
- **Robustness.** Corrupt/oversized localStorage no longer blanks the app (error boundary + validation + quota fallback); SSE parsing handles CRLF, split chunks,
  U+2028/9 and mid-stream drops; an interrupted question leaves a visible note; IME Enter no longer sends; the compare table dims while reloading; the Compare URL race
  is gone; invented 30 s retry countdown removed; catalog load validates duplicate ids, severities and page numbers.
- **3D / cursor.** A regression of mine had removed the environment map (`scene.environment` was never set), leaving the metals dark - restored; the poster now
  fades out only after real frames are rendered; a lost GPU context falls back to the poster; hidden hero copy/legend are no longer clickable or focusable;
  textures are shared and disposed; adaptive resolution ignores one-off hitches; WebGL2 (not WebGL1) is required; the cursor handles cancelled gestures, window blur,
  disabled and non-text inputs, `contenteditable`, and no longer flashes at the top-left.
- **Smaller:** Retry-After header on 429s, a concurrency guard on the assistant, `/api/health` no longer reveals the server path, punctuation-only searches no longer
  match everything, `GET /api/products` no longer returns an empty criteria object per product, `POST /api/recommend` rejects requirement sets that select nothing,
  light-theme text contrast (`--subtle`, gradient headline), `shadow-pop` defined, hover lift restored on staggered cards.

**Live re-check after the audit (real Groq, `openai/gpt-oss-120b`; raw output in `docs/runs/live_run4_post_audit.*`).** The stricter verifier was run on the five demo
questions: 4 of 5 verified; the comparison fell back to catalog values because the datasheet writes dimensions as `100x87mm` while the model wrote `100×87 mm` - a
verifier false-negative that was fixed (numbers glued to letters in catalog text are now read) and given a regression test. Re-asking the comparison 3 times afterwards
gave 2 verified and 1 template fallback (a multi-figure sentence whose power range was not cited to the power fact). The stricter rules therefore trade some prose polish for
traceability; a fallback answer is always correct, just plainer.

Known limitations that remain: the assistant's explanatory prose is verified for numbers, units, products and citations but not for the quality of comparative wording;
a few flags attached to a summary-only value are shown as product-level notes (not on a specific spec row); `-25 -20 °C`-style free text is not parsed as a range; software-GL
detection depends on the browser reporting a performance caveat (a browser forced onto SwiftShader still runs the 3D hero, slowly).
