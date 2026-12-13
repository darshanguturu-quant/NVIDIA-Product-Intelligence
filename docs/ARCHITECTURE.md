# Architecture

This document describes what is **implemented in the repository**. Items listed under "Not implemented" are plans only.

## System

```mermaid
flowchart LR
  UI["React + Vite frontend"] -->|REST / SSE /api| API["FastAPI"]
  API --> DET["Deterministic services<br/>search, filter, compare, recommend"]
  API --> AST["Assistant pipeline"]
  DET --> CAT[("Excel catalog<br/>loaded in memory")]
  AST --> DET
  AST --> REG{"LLM_PROVIDER"}
  REG --> GROQ["Groq adapter"]
  REG -.->|optional, not verified live| NIM["NIM adapter"]
  API --> DB[("SQLite<br/>users, documents, events")]
  PDF["Datasheet PDFs"] -->|"scripts/build_catalog.py<br/>(no LLM)"| CAT
```

## Assistant request

```mermaid
sequenceDiagram
  participant U as Client
  participant S as Assistant service
  participant L as LLM provider
  participant C as Catalog services
  U->>S: question + history
  S->>L: understand (intent + requirements as JSON)
  S->>C: retrieve / filter / compare
  C-->>S: cited facts, statuses, limitations
  S->>L: phrase the answer from the evidence
  S->>S: verify citations and numbers
  alt verification fails twice
    S->>S: build answer from catalog values
  end
  S-->>U: answer, sources, grounding, telemetry
```

## Retrieval and routing

```mermaid
flowchart TD
  Q["Question"] --> R{"router.classify"}
  R -->|compatibility + named product| C["compatibility service<br/>no model call"]
  R -->|otherwise| U["LLM: intent + requirements"]
  U --> F["follow-up context from history"]
  F --> G["deterministic retrieval / filtering"]
  G -->|no requirements to filter on| H["hybrid search<br/>shown as unconfirmed matches"]
  G --> E["evidence with spec ids"]
  C --> E
  H --> E
```

- **Hybrid search** (`services/retrieval/`): BM25 over one record per product plus datasheet page passages, fused
  by reciprocal rank with optional local `all-MiniLM-L6-v2` embeddings. The model is loaded in the background;
  until it is ready, and when it is unavailable (`EMBEDDINGS=off` or not cached), search is keyword only and the
  response says so. `sentence-transformers` is not a required dependency. Passages help find products; values
  always come from catalog rows.
- **Compatibility** (`services/compatibility.py`): module/system verdicts are `LISTED`,
  `SAME_FAMILY_UNCONFIRMED`, `NOT_STATED`, `UNVERIFIABLE` or `NOT_A_PAIR`. Absence is never read as "incompatible".
- **Confidence** (`services/assistant/confidence.py`): high / medium / low from citations, confirmation status,
  datasheet flags and measurement basis, with reasons.

Endpoints: `POST /api/search/hybrid`, `POST /api/compatibility`, `GET /api/compatibility/modules?a=&b=`.

## Guardrails and evaluation

`services/guardrails.py` screens input before any model call (instruction override, prompt or secret
extraction, role hijack, fake role tags, requests to invent specifications) and drops suspicious history
turns. It is rule-based and will not catch every attack; the structural controls (model never supplies
ids or values, wording verified against the catalog) are the main protection.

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

Limits: the set is small, and the attack examples were written together with the rules, so their scores do
not show how unseen attacks fare. No live evaluation has been run.

## Organizations, authentication and roles

```mermaid
flowchart LR
  REQ["Request"] --> P{"session cookie<br/>or Bearer token"}
  P -->|valid| U["user row -> org, role"]
  P -->|none, AUTH_MODE=open| A["anonymous customer<br/>of the default org"]
  P -->|none, AUTH_MODE=required| X["401"]
  U --> T["TenantRegistry.get(org)"]
  A --> T
  T --> C[("that org's catalog,<br/>datasheets, search index")]
```

- The organization is read from the signed-in user's database row, never from request input. All catalog,
  search, compare, recommend, compatibility, datasheet and assistant routes resolve data through it.
- The repository catalog belongs to the default organization (`nvidia`). A new organization starts empty.
- Roles: `customer` (use the product tools) and `admin` (also manage that organization's users and assistant
  settings). Organizations are created by the server operator with `python scripts/manage.py`.
- Passwords are hashed with scrypt; sessions are HMAC-signed, expiring tokens in an HttpOnly, SameSite=Strict
  cookie. Deactivating a user takes effect on their next request. Failed sign-ins are throttled per process.
- Per-organization assistant settings are screened by the guardrails and passed to the model as context. The
  built-in prompts still use NVIDIA Jetson/IGX wording, and catalog filters expect the same attribute names.

Limits: SQLite on one server; no password reset, SSO, MFA or audit log; login throttling is per process. For
internet use set `AUTH_MODE` deliberately and `COOKIE_SECURE=true` behind HTTPS.

## Document management

```mermaid
stateDiagram-v2
  [*] --> queued: upload (admin)
  queued --> processing
  processing --> extracted: deterministic extraction
  processing --> failed: problems recorded
  failed --> processing: reprocess
  extracted --> published: publish snapshot
  published --> published: roll back / forward
```

- Extraction is `scripts/build_catalog.py`, loaded unchanged: **no model call**, and every specification keeps
  its source file and page. Text that looks like instructions to a model fails extraction for manual review.
- Upload limits: PDF only, 10 MB, 50 pages. Versions are kept per organization.
- Nothing goes live until **publish**, which builds and validates a new snapshot and reports added, removed and
  changed products; removals need confirmation. The committed NVIDIA workbook is never overwritten.
- The extractor only understands the layout of the current datasheets (one `Spec type / Attribute / Value`
  table per page). Other layouts appear as extraction failures; supporting one needs a new extractor.
- Background processing is in-process; a server restart leaves a job `processing` until it is reprocessed.

## Analytics

Routes record events (`chat`, `chat_error`, `search`, `compare`, `recommend`, `product_view`) into the
`events` table with the caller's organization. `GET /api/admin/analytics` aggregates **only those events**
plus the organization's catalog: activity, referenced products, repeated questions, unanswered questions,
latency percentiles, model calls, tokens and errors, and catalog completeness. A new organization shows empty
states. Events are deleted after `ANALYTICS_RETENTION_DAYS` (90) when analytics are read.

Question text is stored by default and may contain customer information; set
`ANALYTICS_STORE_QUESTIONS=false` to store none, or `ANALYTICS_ENABLED=false` to record nothing.

## Model providers
`app/services/llm.py` defines the `LLM` protocol and a `PROVIDERS` registry selected by `LLM_PROVIDER`.
`groq` (default) and `nim` are registered; see [NVIDIA.md](NVIDIA.md). Adapters raise `LLMError` (never invent an answer) and report token counts with
`record_tokens`.

## Telemetry
Each chat response carries `telemetry`: provider, model calls, errors, model time, total time and token counts.
Calls and time are measured by the `MeteredLLM` wrapper. Token counts come from the provider's response and are
`null` when it reports none.

## Audit findings (baseline `985ca72`)

| Area | Finding | Status |
|---|---|---|
| Grounding | Verbatim values with datasheet + page; answer verifier with catalog-value fallback | Existing strength |
| Tenancy / auth | One global catalog, no authentication or roles | Addressed |
| Search | Keyword AND-match only; no datasheet passage search | Addressed by hybrid search |
| Prompts | "NVIDIA Jetson/IGX" hardcoded | Open |
| Observability | No latency or token capture | Addressed |
| Observability | No request history | Addressed |
| Ingestion | Expects one `Spec type / Attribute / Value` table per page; other layouts fail loudly | Constraint |
| Ingestion | Spec ids are positional and change on rebuild | Constraint: version whole catalog snapshots |
| Verifier | Comparative wording is not checked; Unicode minus handling | Deferred |

## Not implemented
NVIDIA NeMo, Triton and Omniverse are not integrated; NIM has not been verified live.
