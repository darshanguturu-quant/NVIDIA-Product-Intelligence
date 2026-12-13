from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Query

from app.api.deps import Principal, get_catalog, require_admin
from app.core.config import PROJECT_ROOT, get_settings
from app.core.errors import ApiError
from app.services import analytics
from app.services.catalog import Catalog
from app.services.evaluation import run

router = APIRouter(prefix="/admin", tags=["analytics"])
EVAL_DIR = PROJECT_ROOT / "evaluation"


@router.get("/analytics", summary="Usage analytics for your organization (recorded events only)")
def get_analytics(days: int = Query(30, ge=1, le=90), p: Principal = Depends(require_admin),
                  catalog: Catalog = Depends(get_catalog)):
    return analytics.summary(p.org_id, catalog, days)


def _default_only(p: Principal) -> None:
    if p.org_id != get_settings().default_org:
        raise ApiError(404, "NO_EVALUATION_SET", "The evaluation set covers the default catalog only.")


@router.get("/evaluation", summary="Latest saved evaluation reports")
def get_evaluation(p: Principal = Depends(require_admin)):
    _default_only(p)
    out = {}
    for mode in ("offline", "live"):
        path = EVAL_DIR / f"latest_{mode}.json"
        out[mode] = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
    return out


@router.post("/evaluation/run", summary="Run the free offline evaluation now (no model calls; not saved)")
def run_evaluation(p: Principal = Depends(require_admin), catalog: Catalog = Depends(get_catalog)):
    _default_only(p)
    return run(catalog, EVAL_DIR / "golden.json", get_settings().datasheet_folder)
