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
| Search | Keyword AND-match only; no datasheet passage search | Open |
| Prompts | "NVIDIA Jetson/IGX" hardcoded | Open |
| Observability | No latency or token capture | Addressed |
| Observability | No request history | Open |
| Ingestion | Expects one `Spec type / Attribute / Value` table per page; other layouts fail loudly | Constraint |
| Ingestion | Spec ids are positional and change on rebuild | Constraint: version whole catalog snapshots |
| Verifier | Comparative wording is not checked; Unicode minus handling | Deferred |

## Not implemented
Hybrid search, guardrails and evaluation, multi-company access, document management, analytics, NVIDIA NIM
adapter, digital twin. NVIDIA NeMo, Triton and Omniverse are not integrated.
