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

## Model providers
`app/services/llm.py` defines the `LLM` protocol and a `PROVIDERS` registry selected by `LLM_PROVIDER`.
Only `groq` is registered. Adapters raise `LLMError` (never invent an answer) and report token counts with
`record_tokens`.

## Telemetry
Each chat response carries `telemetry`: provider, model calls, errors, model time, total time and token counts.
Calls and time are measured by the `MeteredLLM` wrapper. Token counts come from the provider's response and are
`null` when it reports none.

## Audit findings (baseline `985ca72`)

| Area | Finding | Status |
|---|---|---|
| Grounding | Verbatim values with datasheet + page; answer verifier with catalog-value fallback | Existing strength |
| Tenancy / auth | One global catalog, no authentication or roles | Open |
| Search | Keyword AND-match only; no datasheet passage search | Addressed by hybrid search |
| Prompts | "NVIDIA Jetson/IGX" hardcoded | Open |
| Observability | No latency or token capture | Addressed |
| Observability | No request history | Open |
| Ingestion | Expects one `Spec type / Attribute / Value` table per page; other layouts fail loudly | Constraint |
| Ingestion | Spec ids are positional and change on rebuild | Constraint: version whole catalog snapshots |
| Verifier | Comparative wording is not checked; Unicode minus handling | Deferred |

## Not implemented
Multi-company access, document management, analytics, NVIDIA NIM
adapter, digital twin. NVIDIA NeMo, Triton and Omniverse are not integrated.
