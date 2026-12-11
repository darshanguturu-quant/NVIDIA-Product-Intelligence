"""Loads and validates data/nvidia_product_catalog.xlsx into immutable in-memory objects."""
from __future__ import annotations

from pathlib import Path

import openpyxl

from app.core.errors import CatalogError
from app.models.domain import Flag, Product, Spec
from app.services.derive import enrich

REQUIRED = {
    "Products": ["product_id", "product_name", "source_pdf", "pages", "datasheet_summary"],
    "Specifications": ["spec_id", "product_id", "spec_type", "attribute", "value", "source_pdf", "page", "flag_ids"],
    "Flags": ["flag_id", "product_id", "severity", "kind", "attribute", "message", "source_pdf", "page"],
}
SUMMARY_TYPE = "Datasheet Summary"


def _sheet(wb, name: str) -> list[dict]:
    if name not in wb.sheetnames:
        raise CatalogError(f"Catalog is missing sheet '{name}'")
    ws = wb[name]
    head = [c.value for c in ws[1]]
    missing = [c for c in REQUIRED[name] if c not in head]
    if missing:
        raise CatalogError(f"Sheet '{name}' is missing columns: {missing}")
    return [dict(zip(head, r)) for r in ws.iter_rows(min_row=2, values_only=True) if any(v is not None for v in r)]


def _page(v, what: str) -> int:
    try:
        n = int(v)
    except (TypeError, ValueError) as e:
        raise CatalogError(f"{what}: page {v!r} is not a number") from e
    if n < 1:
        raise CatalogError(f"{what}: page must be >= 1")
    return n


def _s(v) -> str | None:
    return None if v is None or str(v).strip() == "" else str(v)


class Catalog:
    def __init__(self, products: dict[str, Product], flags: dict[str, Flag], source: Path):
        self.products = products
        self.flags = flags
        self.source = source
        self.specs = {s.spec_id: s for p in products.values() for s in ([p.summary] if p.summary else []) + p.specs}

    @property
    def spec_count(self) -> int:
        return len(self.specs)

    def flags_for(self, spec_ids: tuple[str, ...]) -> list[Flag]:
        return [self.flags[i] for i in spec_ids if i in self.flags]

    @classmethod
    def load(cls, path: Path) -> "Catalog":
        if not path.exists():
            raise CatalogError(f"Catalog file not found: {path}")
        try:
            wb = openpyxl.load_workbook(path, read_only=False, data_only=True)
        except Exception as e:  # corrupt / not an xlsx
            raise CatalogError(f"Cannot read catalog {path}: {e}") from e
        products: dict[str, Product] = {}
        for r in _sheet(wb, "Products"):
            pid = _s(r["product_id"])
            if not pid:
                raise CatalogError("Products sheet has a row without product_id")
            if pid in products:
                raise CatalogError(f"Duplicate product_id {pid}")
            products[pid] = Product(pid, _s(r["product_name"]) or pid, _s(r["source_pdf"]) or "",
                                    int(r["pages"] or 1), None)
        flags: dict[str, Flag] = {}
        for r in _sheet(wb, "Flags"):
            if r["product_id"] not in products:
                raise CatalogError(f"Flag {r['flag_id']} references unknown product {r['product_id']}")
            if r["severity"] not in ("CONFLICT", "AMBIGUOUS", "INFO"):
                raise CatalogError(f"Flag {r['flag_id']} has invalid severity {r['severity']!r}")
            if r["flag_id"] in flags:
                raise CatalogError(f"Duplicate flag_id {r['flag_id']}")
            f = Flag(r["flag_id"], r["product_id"], r["severity"], r["kind"], _s(r["attribute"]),
                     r["message"], r["source_pdf"], _page(r["page"], r["flag_id"]))
            flags[f.flag_id] = f
            products[f.product_id].flags.append(f)
        for r in _sheet(wb, "Specifications"):
            pid = r["product_id"]
            if pid not in products:
                raise CatalogError(f"Spec {r['spec_id']} references unknown product {pid}")
            ids = tuple(i for i in (r["flag_ids"] or "").split(",") if i)
            bad = [i for i in ids if i not in flags]
            if bad:
                raise CatalogError(f"Spec {r['spec_id']} references unknown flags {bad}")
            if any(r["spec_id"] == x.spec_id for x in products[pid].specs) or (products[pid].summary and products[pid].summary.spec_id == r["spec_id"]):
                raise CatalogError(f"Duplicate spec_id {r['spec_id']}")
            s = Spec(r["spec_id"], pid, r["spec_type"], r["attribute"], _s(r["value"]),
                     r["source_pdf"], _page(r["page"], r["spec_id"]), ids)
            if s.spec_type == SUMMARY_TYPE:
                products[pid].summary = s
            else:
                products[pid].specs.append(s)
        for p in products.values():
            if not p.specs:
                raise CatalogError(f"Product {p.product_id} has no specifications")
            enrich(p)
        return cls(products, flags, path)
