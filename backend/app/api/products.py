from __future__ import annotations

from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse

from app.api.deps import Principal, get_catalog, get_datasheet_dir, get_principal, require_product
from app.core.errors import ApiError
from app.schemas.common import FlagOut, SpecOut
from app.schemas.query import ProductQuery
from app.schemas.results import ProductDetail, ProductList, SourcesResponse
from app.services import analytics
from app.services import presenters as pr
from app.services.catalog import Catalog
from app.services.listing import run_query

router = APIRouter(tags=["products"])


@router.get("/products", response_model=ProductList, summary="List / filter / sort products")
def list_products(query: Annotated[ProductQuery, Query()], catalog: Catalog = Depends(get_catalog)):
    """Filter by category, platform, AI performance (metric-aware), RAM, power, operating temperature,
    connectivity and more. Products are only returned when every requirement is MET; products the catalog
    cannot verify are listed in `unverified` (or returned when `include_unverified=true`)."""
    return run_query(catalog, query)


@router.get("/products/{product_id}", response_model=ProductDetail, summary="Full product detail")
def get_product(product_id: str, catalog: Catalog = Depends(get_catalog), p: Principal = Depends(get_principal)):
    product = require_product(catalog, product_id)
    analytics.record(p.org_id, "product_view", products=[product_id])
    return pr.detail(product)


@router.get("/products/{product_id}/sources", response_model=SourcesResponse,
            summary="Datasheet source (file, page, attribute, value) for every specification")
def product_sources(product_id: str, attribute: str | None = None, catalog: Catalog = Depends(get_catalog)):
    p = require_product(catalog, product_id)
    specs = ([p.summary] if p.summary else []) + p.specs
    if attribute:
        specs = [s for s in specs if s.attribute.lower() == attribute.lower()]
        if not specs:
            raise ApiError(404, "ATTRIBUTE_NOT_FOUND", f"'{attribute}' is not in the catalog for {p.name}.",
                           {"available": sorted({s.attribute for s in p.specs})})
    return SourcesResponse(product_id=p.product_id, datasheet=p.source_pdf, count=len(specs),
                           sources=[pr.source_ref(s) for s in specs])


@router.get("/specs/{spec_id}", response_model=SpecOut, summary="One specification with its source")
def get_spec(spec_id: str, catalog: Catalog = Depends(get_catalog)):
    s = catalog.specs.get(spec_id)
    if not s:
        raise ApiError(404, "SPEC_NOT_FOUND", f"No specification with id '{spec_id}'.")
    return pr.spec_out(s)


@router.get("/datasheets/{product_id}", summary="Original datasheet PDF (open with #page=N)",
            response_class=FileResponse)
def get_datasheet(product_id: str, catalog: Catalog = Depends(get_catalog),
                  folder: Path = Depends(get_datasheet_dir)):
    p = require_product(catalog, product_id)
    path = (folder / p.source_pdf).resolve()
    if not path.is_relative_to(folder.resolve()) or not path.is_file():
        raise ApiError(404, "DATASHEET_FILE_MISSING", f"Datasheet file '{p.source_pdf}' is not available on the server.")
    return FileResponse(path, media_type="application/pdf", filename=p.source_pdf, content_disposition_type="inline")


@router.get("/flags", response_model=list[FlagOut], summary="Conflicts / ambiguities found during ingestion")
def list_flags(product_id: str | None = None, severity: str | None = None, catalog: Catalog = Depends(get_catalog)):
    if product_id:
        require_product(catalog, product_id)
    if severity and severity.upper() not in {"CONFLICT", "AMBIGUOUS", "INFO"}:
        raise ApiError(422, "INVALID_SEVERITY", "severity must be CONFLICT, AMBIGUOUS or INFO")
    return [pr.flag_out(f) for f in catalog.flags.values()
            if (not product_id or f.product_id == product_id) and (not severity or f.severity == severity.upper())]
