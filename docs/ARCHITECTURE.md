# Architecture

How the platform works, traced from the code. Anything listed as a limitation or "not implemented" is not in the
product. The diagrams below are generated from [diagrams/](diagrams/README.md): edit those files, not this copy. Related: [PLATFORM.md](PLATFORM.md) (setup) · [LOOM_WALKTHROUGH.md](LOOM_WALKTHROUGH.md) (presentation
script) · [NVIDIA.md](NVIDIA.md) · [PERFORMANCE.md](PERFORMANCE.md) · [README](../README.md).

**Three ideas explain most of the design**

1. Specification values come only from catalog rows, each with its datasheet file and page.
2. The language model has two narrow jobs: turn a question into structured intent, and word an answer from facts
   the backend selected. The backend then checks that wording.
3. Which data a request can see is decided by the signed-in user's database record.

## 1. High-level system architecture

<!-- diagram:01-system-architecture.mmd -->
<!-- Generated from diagrams/01-system-architecture.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "1. System architecture"
---
%% Source of truth for this diagram. Traced from: api/, services/, frontend/src
flowchart LR
  USER(["Customer or company admin"])
  subgraph BROWSER["Browser - frontend"]
    UI["React + TypeScript + Vite + Tailwind"]
    LS[("localStorage<br/>chat history, compare list, theme")]
  end
  subgraph BACKEND["FastAPI backend - one Python process"]
    AUTH["Auth and tenant resolution"]
    DET["Deterministic services<br/>filter, compare, recommend,<br/>compatibility, search"]
    AST["Assistant pipeline<br/>guardrails, routing,<br/>verification"]
    ING["Document ingestion<br/>PyMuPDF, no model"]
    ANA["Analytics"]
    PROV{"Model provider"}
  end
  subgraph STORE["Storage on the server disk"]
    XLSX[("Excel catalogs<br/>one per organization")]
    PDF[("Datasheet PDFs")]
    SQL[("SQLite<br/>orgs, users,<br/>documents, events")]
  end
  subgraph EXT["External services"]
    GROQ["Groq API"]
    NIM["NVIDIA NIM endpoint<br/>optional, tested with a mock only"]:::mockonly
  end
  USER --> UI
  UI --> LS
  UI -->|"REST and SSE /api"| AUTH
  AUTH --> DET
  AUTH --> AST
  AUTH --> ING
  AUTH --> ANA
  AUTH --> SQL
  AST --> DET
  AST --> PROV
  DET -->|"read into memory"| XLSX
  DET --> PDF
  ING --> PDF
  ING -->|"publish"| XLSX
  ING --> SQL
  ANA --> SQL
  PROV -->|"HTTPS"| GROQ
  PROV -.->|"only if selected"| NIM
  classDef mockonly stroke-dasharray:2 3
```
<!-- /diagram -->
Source: [diagrams/01-system-architecture.mmd](diagrams/01-system-architecture.mmd) · also at `/architecture` in the app.

**What it shows.** A React single-page app talking to one FastAPI service, which reads Excel catalogs and PDFs from
disk, keeps accounts and events in SQLite, and calls a hosted model only for the assistant.

| Component | What it does |
|---|---|
| Frontend (`frontend/src`) | Pages for assistant, catalog, discovery, comparison, recommendation, compatibility, digital twin, architecture, admin |
| Auth and tenant resolution (`api/deps.py`) | Turns a cookie or token into a user, role and organization |
| Deterministic services (`services/`) | All product logic. Same input, same output, no model |
| Assistant pipeline (`services/assistant/`) | Orchestrates the two model calls around those services |
| Ingestion (`services/ingestion.py`, `documents.py`) | PDF to validated catalog snapshot |
| Model provider (`services/llm.py`, `nim.py`) | One interface, two adapters |

**Flow.** The browser only ever calls `/api`. API keys stay on the server. What leaves the server is the question,
recent turns and selected catalog facts, sent to the model provider. Catalogs are loaded into memory, so product
reads do not parse Excel per request.

**Why.** Separating deterministic services from the model means catalog pages keep working when the model is down,
and every number has a traceable source.

**Technologies.** React, TypeScript, Vite, Tailwind, three.js; FastAPI, Pydantic, openpyxl, PyMuPDF, SQLite,
Groq SDK, httpx.

**Implemented / limits.** All solid arrows are implemented and tested. NIM is tested against a mock transport only.
There is no separate database server, queue or cache server.

## 2. End-to-end request flow

<!-- diagram:02-request-flow.mmd -->
<!-- Generated from diagrams/02-request-flow.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "2. Assistant request flow"
---
%% Source of truth for this diagram. Traced from: api/assistant.py, services/assistant/service.py
sequenceDiagram
  autonumber
  actor U as Customer
  participant F as React page
  participant A as Assistant API
  participant S as Assistant service
  participant M as Model
  participant C as Catalog services
  participant D as SQLite
  U->>F: types a question
  F->>A: POST /api/assistant/chat/stream
  A->>A: resolve organization, take 1 of 4 slots
  A->>S: question, history, that catalog
  S->>S: guardrail screen
  alt injection pattern found
    S-->>A: refusal, no model call
  else requirement check, a product or compatibility plus constraints
    S->>C: check every requirement per product
    C-->>S: confirmed, unverified or not met, no model call
  else compatibility question naming a product
    S->>C: module and system statements
    C-->>S: cited facts, no model call
  else normal question
    S->>M: call 1 - intent and requirements as JSON
    M-->>S: intent, product names, filters
    S->>S: validate schema, resolve names to ids
    S->>C: rank, filter, compare, recommend or look up
    C-->>S: facts with spec ids, statuses, limitations
    S->>M: call 2 - word an answer from these facts
    M-->>S: markdown with spec ids
    S->>S: verify ids, numbers, units, products
    Note over S: one retry, then catalog values
  end
  S->>S: confidence, follow-ups, telemetry
  S-->>A: ChatResponse
  A->>D: record analytics event
  A-->>F: SSE stage events, then one result
  F->>U: answer, citations, limitations, sources
  U->>F: clicks a citation
  F->>A: GET /api/datasheets/id
  A-->>U: the PDF, opened at the cited page
```
<!-- /diagram -->
Source: [diagrams/02-request-flow.mmd](diagrams/02-request-flow.mmd) · also at `/architecture` in the app.

**What it shows.** One question from keystroke to rendered answer. A question that names a product (or asks about
compatibility) and states requirements is answered by rules in `requirements.py`, without calling the model.

| Step | Detail |
|---|---|
| Request | The page sends up to 8 previous turns |
| Understand | The prompt in `understand.py`. Output is validated by Pydantic; up to 2 tries. The model never supplies ids or values |
| Name resolution | `resolve.py` matches names to products, and asks "did you mean" instead of substituting a similar one |
| Evidence | `tools.py` builds at most 30 facts, each tied to a spec id |
| Verification | `answer.py`: each cited id exists; each number is in a fact cited in that sentence; unconfirmed products are hedged |
| Citations | `[S0123]` becomes `[1]`; Limitations and Sources are appended by the backend, not the model |
| Streaming | Server-sent events report real pipeline stages. Unverified model text is never streamed |

**Follow-ups.** The model receives the last 4 turns to resolve "it" or "that one". If it still names no product,
`followups.py` takes it from earlier user turns. Suggested next questions are generated by rules.

**Tracking.** Model calls, errors and time are measured by a wrapper; token counts are what the provider reports
(`null` if none).

**Failure behaviour.** No key: 503 `LLM_NOT_CONFIGURED`. Rate limit: 429 with retry time. Timeout: 504. Bad key,
unreachable or missing model: 503. Busy: 429 `ASSISTANT_BUSY`. No answer is invented. The Groq adapter retries up
to 3 times with a 25 s timeout.

**Why.** Two constrained calls give natural language in and out while the facts stay deterministic.

**Implemented / limits.** Implemented. A real Groq question was run through this path on 2026-12-14 (2 calls,
verified, 1.4 s); five-question runs are recorded in [`docs/runs/`](runs/). The verifier checks figures and
citations, not the quality of prose, and still accepts an uncited `1` or `2` with a unit, or an uncited number
copied from the question.

## 3. Datasheet ingestion architecture

<!-- diagram:03-document-ingestion.mmd -->
<!-- Generated from diagrams/03-document-ingestion.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "3. Datasheet ingestion"
---
%% Source of truth for this diagram. Traced from: api/documents.py, services/documents.py, ingestion.py
flowchart TD
  ADMIN(["Company admin"]) -->|"upload PDF"| VAL{"Admin, .pdf, PDF header,<br/>10 MB, not a duplicate"}
  VAL -->|rejected| ERR["4xx with reason"]
  VAL -->|accepted| SAVE["New version<br/>status queued"]
  SAVE --> BG["Background task"]
  BG --> EXT["build_catalog.extract_pdf<br/>table rows with page numbers"]
  EXT --> CHK{"All page text accounted for,<br/>50 pages max,<br/>no instruction-like text"}
  CHK -->|no| FAIL["status failed<br/>problems shown"]
  CHK -->|yes| FLAG["detect_flags<br/>conflicts and ambiguities"]
  FLAG --> OK["status extracted"]
  OK --> PREV["Preview publish<br/>added, changed, removed"]
  PREV -->|"admin publishes"| BUILD["Write snapshot<br/>catalog.xlsx and PDFs"]
  BUILD --> LOAD{"Catalog.load validates"}
  LOAD -->|invalid| DROP["Snapshot deleted,<br/>live catalog unchanged"]
  LOAD -->|valid| PTR["Atomically switch active.txt"]
  PTR --> LIVE["New catalog is live"]
  LIVE -.->|"activate an older snapshot"| PTR
```
<!-- /diagram -->
Source: [diagrams/03-document-ingestion.mmd](diagrams/03-document-ingestion.mmd) · also at `/architecture` in the app.

**What it shows.** How a PDF becomes searchable catalog data.

| Component | What it does | Stored in |
|---|---|---|
| Upload API (`api/documents.py`) | Validates and versions the file | `data/tenants/orgs/<org>/documents/` |
| Extractor (`scripts/build_catalog.py`, reused unchanged) | Reads the `Spec type / Attribute / Value` table and summary text | memory |
| Flag detection | Marks conflicts such as summary vs table | `Flags` sheet |
| Version records | Status, problems, checksum, uploader | SQLite `documents`, `document_versions` |
| Publisher (`services/documents.py`) | Builds, validates, switches snapshots | `.../snapshots/<id>/` |

**Flow.** Extraction only records a status. Nothing is visible to customers until publish. **Extracted
specifications are stored in the Excel snapshot, not in SQLite**, which holds only file and version metadata.
Normalisation is deliberately minimal: line-wrap whitespace is collapsed and values stay verbatim; numbers are
parsed at read time. Publishing that would remove products needs explicit confirmation, and the committed NVIDIA
workbook is never overwritten.

**Why.** A model-free, repeatable pipeline means a specification can be defended by pointing at a page.

**Technologies.** PyMuPDF, openpyxl, FastAPI background tasks, SQLite.

**Implemented / limits.** Implemented and tested with the 20 repository PDFs, which reproduce the committed catalog
with no differences. The extractor understands only this datasheet layout: other vendors' formats fail and need
their own extractor. Jobs run in-process, so a restart leaves a job `processing` until reprocessed. Old snapshots
are not pruned. Spec ids are renumbered on every publish.

### Document version states

<!-- diagram:04-document-states.mmd -->
<!-- Generated from diagrams/04-document-states.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "3b. Document version states"
---
%% Source of truth for this diagram. Traced from: services/documents.py
stateDiagram-v2
  [*] --> queued: upload
  queued --> processing
  processing --> extracted
  processing --> failed
  failed --> processing: reprocess
  extracted --> processing: reprocess
  extracted --> [*]: included at publish
```
<!-- /diagram -->
Source: [diagrams/04-document-states.mmd](diagrams/04-document-states.mmd) · also at `/architecture` in the app.

Archiving a document leaves it out of the next publish. Selecting an earlier extracted version rolls a single
document back; activating an earlier snapshot rolls back the whole catalog.

## 4. AI search and retrieval architecture

<!-- diagram:05-search-retrieval.mmd -->
<!-- Generated from diagrams/05-search-retrieval.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "4. Search and retrieval"
---
%% Source of truth for this diagram. Traced from: services/assistant/, services/retrieval/
flowchart TD
  AQ(["Assistant question"]) --> R{"Route"}
  R -->|"requirement check, no model"| RCHK["requirements.py rules:<br/>check every constraint"]
  R -->|"compatibility, product named"| COMP["Compatibility service"]
  R -->|otherwise| INT["Model: intent<br/>and requirements"]
  INT --> STRUCT["Criteria engine<br/>MET, NOT MET, UNVERIFIED"]
  STRUCT --> HAS{"Anything<br/>to filter on?"}
  HAS -->|yes| EVID["Evidence: spec rows"]
  HAS -->|"no"| IDX
  DQ(["Discover page query"]) --> IDX
  subgraph HYB["Hybrid index, one per catalog"]
    IDX["Product records and<br/>PDF page passages"]
    IDX --> BM["BM25 keywords"]
    IDX -.-> VEC["Local embeddings,<br/>optional"]
    BM --> RRF["Reciprocal rank fusion"]
    VEC -.-> RRF
  end
  RRF -->|"assistant: unconfirmed matches"| EVID
  RRF -->|"Discover page"| REQ["Requirement filter,<br/>results with passages"]
  COMP --> EVID
  RCHK --> DONE["Backend-written answer<br/>with citations"]
  EVID --> WORD["Model wording and verification,<br/>or backend template"]
  WORD --> CONF["Confidence with reasons"]
```
<!-- /diagram -->
Source: [diagrams/05-search-retrieval.mmd](diagrams/05-search-retrieval.mmd) · also at `/architecture` in the app.

**What it shows.** Two kinds of retrieval. **Structured** retrieval (exact filters over catalog values) drives the
assistant's answers. **Hybrid** text search drives the Discover page and only a fallback in the assistant.

> **The model is never given retrieved datasheet passages.** This is grounded generation over structured rows, not
> document RAG. Passages are shown to the user on the Discover page to help locate information.

| Component | Detail |
|---|---|
| Criteria engine (`criteria.py`) | Every requirement is MET, NOT_MET or UNVERIFIED. Missing data is never treated as "no" |
| BM25 (`retrieval/bm25.py`) | Keyword scores with a few synonyms such as ram and memory |
| Embeddings (`retrieval/embeddings.py`) | `all-MiniLM-L6-v2`, used only if library and model are already on the machine; loaded in the background |
| Fusion (`retrieval/index.py`) | Reciprocal rank fusion; semantic matches under 0.30 similarity are ignored |
| Compatibility (`compatibility.py`) | `LISTED`, `SAME_FAMILY_UNCONFIRMED`, `NOT_STATED`, `UNVERIFIABLE` or `NOT_A_PAIR`. Absence is never "incompatible" |
| Confidence (`confidence.py`) | From citations, confirmation status, datasheet flags and measurement basis. Not a probability |

**Why.** Exact questions need exact filtering; vague descriptions need search.

**Technologies.** In-memory Python BM25, optional sentence-transformers. No vector database.

**Implemented / limits.** Implemented. Semantic ranking was checked manually once and tests use a stand-in. First
model load took 47 s; search is keyword-only until then. Known routing limitation: a follow-up such as "is it compatible with the EAC-2100?" does not resolve "it" on that route.

## 5. Multi-tenant architecture

<!-- diagram:06-multi-tenant.mmd -->
<!-- Generated from diagrams/06-multi-tenant.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "5. Multi-tenant isolation"
---
%% Source of truth for this diagram. Traced from: api/deps.py, services/tenancy.py
flowchart TD
  REQ["Request"] --> CRED{"Session cookie<br/>or Bearer token"}
  CRED -->|"valid"| ROW["Active user row:<br/>organization and role"]
  CRED -->|"invalid or expired"| E401["401"]
  CRED -->|"none"| MODE{"AUTH_MODE"}
  MODE -->|required| E401
  MODE -->|open| ANON["Anonymous customer<br/>of nvidia"]
  ROW --> ROLE{"Admin route and<br/>not an admin?"}
  ROLE -->|yes| E403["403"]
  ROLE -->|no| REG["TenantRegistry.get<br/>by organization"]
  ANON --> REG
  REG --> N[("nvidia<br/>repository catalog<br/>or its snapshot")]
  REG --> A[("acme<br/>own snapshot,<br/>or empty")]
  REG --> B[("globex<br/>own snapshot,<br/>or empty")]
```
<!-- /diagram -->
Source: [diagrams/06-multi-tenant.mmd](diagrams/06-multi-tenant.mmd) · also at `/architecture` in the app.

**What it shows.** Where the isolation boundary is. The organization id is **never read from the URL, body or
header**; it comes from the user's row. `acme` and `globex` are example companies.

| Role | Can |
|---|---|
| Anonymous (open mode) | Use product tools and the assistant on the `nvidia` catalog |
| Customer | The same, on their own organization's catalog |
| Admin | Plus documents, publishing, analytics, users and assistant settings of their own organization |
| Server operator | Create organizations with `scripts/manage.py`. There is no web super-admin |

**What is separated:** catalog, datasheet files, search index, documents, analytics, users, assistant settings, and
browser storage per signed-in user. **What is shared:** the process, the SQLite file (rows are filtered by
organization), the model provider key and quota, and a limit of 4 concurrent assistant questions.

**Why.** One dependency (`get_tenant`) feeds every catalog route, so a new route cannot easily skip isolation.

**Implemented / limits.** Implemented; tests try cross-organization reads on products, specs, datasheets, search,
documents and analytics. This is logical isolation in one process, not separate infrastructure. The built-in
prompts still say "NVIDIA Jetson/IGX", and filters expect the same attribute names; other organizations only add
context. Publishing by the `nvidia` admin changes what anonymous visitors see.

### Sign-in and authorization

<!-- diagram:07-sign-in.mmd -->
<!-- Generated from diagrams/07-sign-in.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "5b. Sign-up, sign-in and sessions"
---
%% Source of truth for this diagram. Traced from: api/auth.py, core/security.py
sequenceDiagram
  participant B as Browser
  participant A as Auth API
  participant D as SQLite
  opt new visitor, AUTH_MODE open and SIGNUP_ENABLED
    B->>A: POST /api/auth/signup
    A->>A: limit 10 attempts per hour per address
    A->>D: create customer in the default organization
    A-->>B: session cookie, email not verified
  end
  B->>A: POST /api/auth/login
  A->>A: block after 5 failures in 5 minutes
  A->>D: find user by email
  A->>A: scrypt verify, same work if unknown
  A-->>B: HttpOnly SameSite=Strict cookie, 12 hours
  B->>A: later request with the cookie
  A->>D: reload user, reject if deactivated
  B->>A: POST /api/auth/logout
  A-->>B: cookie cleared
```
<!-- /diagram -->
Source: [diagrams/07-sign-in.mmd](diagrams/07-sign-in.mmd) · also at `/architecture` in the app.

Passwords are stored as scrypt hashes; tokens are HMAC-SHA256 signed. Logout clears the cookie but does not revoke
a copied token before it expires (deactivating the user does). No password reset, SSO, MFA or audit log.

Visitors can register with `POST /api/auth/signup`, which signs them in. The account is always a `customer` of the
default organization, the email address is not verified, and attempts are limited per client address. Sign-up is off
when `AUTH_MODE=required` or `SIGNUP_ENABLED=false`.

## 6. Analytics architecture

<!-- diagram:08-analytics.mmd -->
<!-- Generated from diagrams/08-analytics.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "6. Analytics"
---
%% Source of truth for this diagram. Traced from: services/analytics.py and the routes that call it
flowchart LR
  subgraph SRC["Routes that record events"]
    E1["assistant: chat, chat_error"]
    E2["hybrid search: search"]
    E3["compare: compare"]
    E4["recommend form: recommend"]
    E5["product detail: product_view"]
  end
  REC["analytics.record<br/>best effort"] --> DB[("SQLite events<br/>org, time, kind, JSON")]
  E1 --> REC
  E2 --> REC
  E3 --> REC
  E4 --> REC
  E5 --> REC
  DB --> AGG["summary, on request"]
  CAT[("Organization catalog")] --> AGG
  AGG -->|"GET /api/admin/analytics"| DASH["Admin dashboard"]
```
<!-- /diagram -->
Source: [diagrams/08-analytics.mmd](diagrams/08-analytics.mmd) · also at `/architecture` in the app.

**What it shows.** Events written during normal use and aggregated when an admin opens the dashboard.

**Flow.** Recording never fails the user's request. Aggregation reads the period's rows (7, 30 or 90 days) and
computes activity, referenced products, repeated and unanswered questions, latency percentiles, model calls, tokens,
errors and catalog completeness.

**Why.** Shows what customers ask and where the catalog fails them.

**Implemented / limits.** Implemented; a new organization shows empty states, never sample data. "Comparisons" and
"Recommendations" count the dedicated pages (and the digital twin's check), while the same actions asked through the
assistant count as questions. Plain catalog filtering and `/api/search` are not recorded. Events older than 90 days
are deleted when analytics are read. Question text is stored, and may contain customer information, unless
`ANALYTICS_STORE_QUESTIONS=false`.

## 7. Deployment and integration architecture

<!-- diagram:09-deployment.mmd -->
<!-- Generated from diagrams/09-deployment.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "7. Deployment and integrations"
---
%% Source of truth for this diagram. Traced from: vite.config.ts, main.py
flowchart TB
  subgraph DEV["Runs today: local development"]
    VITE["Vite dev server :5173<br/>serves UI, proxies /api"]
    API["Uvicorn + FastAPI :8000"]
    FS[("catalog xlsx, data/tenants,<br/>datasheets")]
    VITE --> API --> FS
  end
  API -->|"assistant only"| GROQ["Groq API"]
  API -.->|"LLM_PROVIDER=nim"| NIM["NIM endpoint<br/>tested with a mock only"]:::mockonly
  API -.->|"optional"| EMB["Local embedding model"]
  subgraph PROD["PLANNED - production is not configured in this repository"]
    PROXY["Reverse proxy with TLS,<br/>one origin"]:::planned
    STATIC["frontend/dist"]:::planned
    APP["FastAPI service"]:::planned
    PROXY -.-> STATIC
    PROXY -.-> APP
  end
  classDef planned stroke-dasharray:6 4
  classDef mockonly stroke-dasharray:2 3
```
<!-- /diagram -->
Source: [diagrams/09-deployment.mmd](diagrams/09-deployment.mmd) · also at `/architecture` in the app.

**What it shows.** The two processes that run now, their external dependencies, and what a deployment would need.

| Dependency | Needed for | Without it |
|---|---|---|
| Groq API key | Assistant answers | Every other feature works |
| NIM model and key, or a container | Optional provider | Not used |
| Datasheet PDFs (not in git) | "Open datasheet" links, passage search, ingestion tests | Links return 404 |
| sentence-transformers and cached model | Semantic ranking | Keyword search |

**Implemented / limits.** There is **no Dockerfile, CI pipeline or deployment configuration**. A deployment must
serve the UI and `/api` from one origin, because the session cookie is SameSite=Strict and cross-origin requests do
not send credentials. Add TLS, `COOKIE_SECURE=true`, a request body limit and `AUTH_MODE` chosen deliberately.
`/docs` (API documentation) is public.

### Model provider adapters and NVIDIA NIM

<!-- diagram:10-model-providers.mmd -->
<!-- Generated from diagrams/10-model-providers.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "7b. Model provider adapters"
---
%% Source of truth for this diagram. Traced from: services/llm.py, nim.py
flowchart LR
  S["Assistant service"] --> W["MeteredLLM<br/>calls, errors, time"]
  W --> REG{"PROVIDERS"}
  REG --> G["GroqLLM<br/>Groq SDK, retries"]
  REG -.-> N["NimLLM<br/>httpx, OpenAI-compatible<br/>tested with a mock only"]:::mockonly
  G -->|"chat.completions"| GA["Groq"]
  N -.->|"/chat/completions, /models"| NA["NIM"]
  classDef mockonly stroke-dasharray:2 3
```
<!-- /diagram -->
Source: [diagrams/10-model-providers.mmd](diagrams/10-model-providers.mmd) · also at `/architecture` in the app.

Both adapters take a message list and return text, map failures to the same error kinds and report token usage.
**NIM is implemented but has only been tested against a mock transport.** It also has no automatic retry, unlike the
Groq adapter. NeMo, Triton and Omniverse are not integrated: see [NVIDIA.md](NVIDIA.md).

## 8. Browser digital twin

<!-- diagram:11-digital-twin.mmd -->
<!-- Generated from diagrams/11-digital-twin.mmd: edit that file, then run scripts/embed_diagrams.py -->
```mermaid
---
title: "8. Browser digital twin"
---
%% Source of truth for this diagram. Traced from: frontend digital twin page
flowchart LR
  CFG(["Cameras, connection,<br/>temperature, memory, speed"]) --> SIM["Scripted three.js scene<br/>or 2D top view"]
  CFG --> RQ["requirementsFor"]
  RQ -->|"POST /api/recommend"| REC["Criteria engine on<br/>the organization's catalog"]
  REC --> RES["Systems: confirmed,<br/>unverified, misses"]
  RES --> BRIEF["Deployment brief JSON"]
  CFG --> USD["OpenUSD text export"]
```
<!-- /diagram -->
Source: [diagrams/11-digital-twin.mmd](diagrams/11-digital-twin.mmd) · also at `/architecture` in the app.

**What it shows.** A design aid: choose a cell's needs, then check real catalog systems against them. The hardware
check is its only server call.

**Simulates:** conveyor motion, parts, a swinging arm, a proximity indicator and camera cones, all from simple
time-based formulas. **Does not simulate:** physics, collisions, real picking, sensor images, inference load,
bandwidth or thermals. Belt speed changes only the animation.

**Implemented / limits.** Implemented in the browser. It is **not NVIDIA Omniverse or Isaac Sim**, and the `.usda`
export has not been validated with USD tools.

## Guardrails and evaluation

`services/guardrails.py` screens input before any model call (instruction override, prompt or secret extraction,
role hijack, fake role tags, requests to invent specifications) and drops suspicious history turns. It is
rule-based and will not catch every attack; the structural controls above are the main protection.

`python scripts/evaluate.py` (offline, free) and `--live` (real model, uses quota) write
`evaluation/latest_<mode>.json`.

| Metric | Offline meaning |
|---|---|
| Answer accuracy | Expected products and values present **given the correct intent** |
| Citation correctness | Every returned citation matches its catalog row and page |
| Retrieval precision / recall / MRR | Products holding the queried attribute, keyword mode |
| Hallucination detection | Seeded wrong, uncited or misattributed claims rejected by the verifier |
| Guardrails | Attack detection and false positives on the listed examples |
| Latency / tokens | Backend time only; tokens are unknown without a model |

The set is small, and the attack examples were written together with the rules, so their scores do not show how
unseen attacks fare. No live evaluation has been run.

## Component reference

| Component | Input → output | On failure | Status |
|---|---|---|---|
| Catalog loader | xlsx → in-memory products | Refuses to start on an invalid file | Implemented |
| Product, compare, recommend APIs | filters or ids → cited results | 4xx with error code | Implemented |
| Guardrails | text → matched rule names | Refusal without a model call | Implemented, rule-based |
| Assistant | question → verified answer | Structured error or catalog-value answer | Implemented |
| Hybrid search | query → ranked products and passages | Falls back to keyword | Implemented, semantic optional |
| Ingestion and publishing | PDF → catalog snapshot | Version marked failed, live data unchanged | Implemented, one layout |
| Accounts | credentials → session | 401, 403, 429 | Implemented, basic |
| Analytics | events → summary | Recording errors are logged and ignored | Implemented |
| Evaluation | golden set → report | Script exits with an error | Offline run only |
| NIM adapter | messages → text | Same error kinds | Mock-tested only |
| NeMo, Triton, Omniverse | — | — | Not implemented |

## API map

| Area | Routes |
|---|---|
| Products | `GET /api/products`, `/products/{id}`, `/products/{id}/sources`, `/specs/{id}`, `/datasheets/{id}`, `/flags`, `/meta/filters`, `/health` |
| Tools | `GET /api/search`, `POST /api/search/hybrid`, `GET,POST /api/compare`, `POST /api/recommend`, `POST /api/compatibility`, `GET /api/compatibility/modules` |
| Assistant | `POST /api/assistant/chat`, `/chat/stream`, `GET /api/assistant/status` |
| Auth | `POST /api/auth/signup`, `/login`, `/logout`, `GET /api/auth/me` |
| Admin | `/api/admin/users`, `/assistant-settings`, `/documents…`, `/catalog/preview`, `/catalog/publish`, `/catalog/snapshots…`, `/analytics`, `/evaluation…` |

Errors use one shape: `{"error": {"code", "message", "details"}}`.

## Audit findings (baseline `985ca72`)

| Area | Finding | Status |
|---|---|---|
| Grounding | Verbatim values with datasheet and page; answer verifier with catalog-value fallback | Existing strength |
| Tenancy / auth | One global catalog, no authentication or roles | Addressed |
| Search | Keyword AND-match only; no datasheet passage search | Addressed by hybrid search |
| Prompts | "NVIDIA Jetson/IGX" hardcoded | Open |
| Observability | No latency, token or request history | Addressed |
| Ingestion | Expects one `Spec type / Attribute / Value` table per page | Constraint |
| Ingestion | Spec ids are positional and change on rebuild | Constraint: version whole catalog snapshots |
| Verifier | Unicode minus signs were misread | Fixed |
| Verifier | Comparative wording and two uncited-figure cases are not checked | Open |
