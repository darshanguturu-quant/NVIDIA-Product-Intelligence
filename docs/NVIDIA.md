# NVIDIA ecosystem: what is and isn't integrated

| Technology | Status | What exists |
|---|---|---|
| NIM | **Implemented, not verified live** | `app/services/nim.py`, tested against a mock HTTP transport |
| NeMo Guardrails / Evaluator | **Not integrated** | Native rule-based guardrails and evaluation suite; notes below |
| Omniverse / Isaac Sim | **Not integrated** | Browser simulation at `/twin` with an OpenUSD text export |
| Triton Inference Server | **Not integrated (future design)** | Notes below |

Nothing here needs NVIDIA hardware or credentials; the application runs without them.

## NIM (optional)
Set in `backend/.env`:

```
LLM_PROVIDER=nim
NIM_MODEL=<model id served by your account or container>
NIM_API_KEY=<key>                                   # hosted endpoint
NIM_BASE_URL=https://integrate.api.nvidia.com/v1    # or your container's /v1 URL
```

The adapter uses the OpenAI-compatible `/chat/completions` and `/models` routes. Before relying on it, check
`GET /api/assistant/status` and run `python scripts/evaluate.py --live`: prompts were written for the Groq
model and another model may fall back to catalog-value answers more often.

## Digital twin
`/twin` is a scripted three.js scene (conveyor, robot arm, cameras, sensor). It has no physics engine. Its
useful part is real: the cell design becomes structured requirements that are checked against the catalog
through `POST /api/recommend`. The `.usda` export describes boxes and cameras; it has **not** been validated
with USD tooling or opened in Omniverse.

A real integration would mean: author the cell as USD assets, run it in Isaac Sim with simulated sensors, and
have this service supply the hardware candidates. That needs an RTX workstation or cloud GPU.

## NeMo (options, not implemented)
- **Guardrails:** NeMo Guardrails could wrap the two model calls with input and output rails. It would not
  replace the deterministic verifier, and it adds a sizeable dependency and extra model calls.
- **Evaluation:** `evaluation/golden.json` could be converted to a NeMo Evaluator dataset for model comparison.

## Triton (future architecture, not implemented)

```mermaid
flowchart LR
  API["FastAPI"] --> P{"LLM_PROVIDER"}
  P --> NIM["NIM endpoint"]
  API -.future.-> T["Triton Inference Server"]
  T -.-> E["embedding model (ONNX)"]
  T -.-> R["re-ranker"]
```

Triton becomes worthwhile when embedding or re-ranking volume is too high for in-process CPU inference. The
seam is the `Embedder` protocol in `services/retrieval/embeddings.py`: a Triton client would implement
`encode()`. At the current size (tens of passages) it would add infrastructure for no measurable benefit.
