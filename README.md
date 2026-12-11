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
