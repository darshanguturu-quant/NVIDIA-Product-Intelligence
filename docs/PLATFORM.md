# Product Intelligence Platform: setup and status

The assistant and catalog basics are in the [README](../README.md). This file covers the platform features.
Design and diagrams: [ARCHITECTURE.md](ARCHITECTURE.md) · NVIDIA status: [NVIDIA.md](NVIDIA.md) ·
Measurements: [PERFORMANCE.md](PERFORMANCE.md) · Presentation: [LOOM1_SCRIPT.md](LOOM1_SCRIPT.md).

## Run

```bash
pip install -r backend/requirements.txt        # now includes pymupdf and python-multipart
cd frontend && npm install                     # now includes mermaid
# then start the backend and frontend as in the README
```

Anonymous use of the NVIDIA catalog works as before. Optional semantic search needs
`pip install sentence-transformers` and a locally cached `all-MiniLM-L6-v2`; otherwise search is keyword only.

## Organizations and users

```bash
python scripts/manage.py create-user nvidia admin@example.com --role admin
python scripts/manage.py create-org acme "Acme Robotics"
python scripts/manage.py create-user acme admin@acme.example --role admin
```

Passwords are prompted for (10+ characters). Sign in at `/login`; administrators get `/admin`.

Visitors can also create their own account on `/login`. It is always a `customer` in the default organization;
administrator accounts are still created as above or by an administrator. Email addresses are not verified.
Set `SIGNUP_ENABLED=false` to turn sign-up off; it is always off when `AUTH_MODE=required`.

A new organization starts with an empty catalog. Its admin uploads datasheets under **Admin → Documents**,
chooses **Preview publish**, then **Publish**. To bring the NVIDIA datasheets under management, the default
organization's admin uses **Import repository datasheets**.

Set `AUTH_MODE=required` to require sign-in for everything, and `COOKIE_SECURE=true` behind HTTPS.

## Pages

| Route | What it does |
|---|---|
| `/discover` | Hybrid search with catalog-checked filters |
| `/compatibility` | Module ↔ system statement check; product vs deployment requirements |
| `/twin` | Browser simulation of an inspection cell, hardware check, OpenUSD text export |
| `/architecture` | Interactive diagrams rendered from [diagrams/](diagrams/README.md) |
| `/admin` | Analytics, documents, AI evaluation, team and assistant settings |

## Status of each capability

| Capability | Status |
|---|---|
| Hybrid search, routing, follow-ups, compatibility, confidence | Implemented and tested |
| Semantic embeddings | Optional; checked manually with the local model, tests use a stand-in |
| Guardrails | Implemented, rule-based |
| Evaluation | Offline run implemented; **no live model evaluation has been run** |
| Organizations, roles, documents, analytics | Implemented and tested |
| Groq | Implemented; live questions run through this pipeline on 2026-12-14 (see the demo pack), automated tests use mocks |
| NVIDIA NIM | Implemented, **mock-tested only** |
| Digital twin | Browser simulation, **not Omniverse** |
| NeMo, Triton | **Not implemented** |

## Before using this beyond a demo

- **Other manufacturers' PDFs:** the extractor understands only the current datasheet layout. Other layouts are
  reported as extraction failures and need their own deterministic extractor.
- The built-in model prompts still say "NVIDIA Jetson/IGX"; other organizations only add context to them.
- Anonymous visitors in `open` mode can use the assistant and so consume model quota.
- No password reset, SSO, MFA, audit log, or per-organization quotas. SQLite, single server.
- Put a reverse proxy in front with a request body limit; old catalog snapshots are never pruned.
- `npm audit` reports 10 advisories (2 low, 4 moderate, 2 high, 2 critical, on 2026-12-14) in `react-router`, KaTeX
  (via `mermaid`) and the Vite/Vitest development tools. Fixing them needs major upgrades, which have not been done.
