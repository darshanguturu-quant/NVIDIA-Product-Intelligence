"""Validate data/nvidia_product_catalog.xlsx against the source PDFs (independent of the builder)."""
import re
from pathlib import Path

import openpyxl
import pytest

fitz = pytest.importorskip("fitz", reason="PyMuPDF is needed to re-verify the catalog against the PDFs (pip install pymupdf)")

ROOT = Path(__file__).resolve().parent.parent
PDFS = sorted((ROOT / "datasheets").glob("*.pdf"))
if not PDFS:
    pytest.skip("datasheets/*.pdf are not in the repository (git-ignored); skipping catalog-vs-PDF verification", allow_module_level=True)
XLSX = ROOT / "data" / "nvidia_product_catalog.xlsx"


def squash(s):
    return re.sub(r"\s+", "", s or "")


@pytest.fixture(scope="module")
def wb():
    return openpyxl.load_workbook(XLSX)


def rows(wb, sheet):
    ws = wb[sheet]
    head = [c.value for c in ws[1]]
    return [dict(zip(head, r)) for r in ws.iter_rows(min_row=2, values_only=True)]


def test_all_20_pdfs_present():
    assert len(PDFS) == 20


def test_every_pdf_is_a_product_and_logged_ok(wb):
    prods = {r["source_pdf"] for r in rows(wb, "Products")}
    assert prods == {p.name for p in PDFS}
    log = rows(wb, "Extraction_Log")
    assert len(log) == 20 and all(r["status"] == "OK" and not r["problems"] for r in log)


@pytest.mark.parametrize("pdf", PDFS, ids=lambda p: p.stem)
def test_spec_rows_account_for_all_pdf_text(wb, pdf):
    """Concatenating the catalog rows reproduces every character of the PDF (nothing dropped/invented)."""
    specs = [r for r in rows(wb, "Specifications") if r["source_pdf"] == pdf.name]
    doc = fitz.open(pdf)
    expected = ""
    for page in doc:
        t = page.get_text()
        expected += t.split("Spec type", 1)[1].split("Value", 1)[1]
    got = "".join(f"{r['spec_type']}{r['attribute']}{r['value']}" for r in specs
                  if r["spec_type"] != "Datasheet Summary")
    assert squash(got) == squash(expected)
    # page numbers valid
    assert {r["page"] for r in specs} <= set(range(1, len(doc) + 1))


def test_every_spec_has_provenance_and_no_formulas(wb):
    for r in rows(wb, "Specifications"):
        assert r["source_pdf"] and isinstance(r["page"], int)
        assert r["value"] not in (None, "") or r["spec_type"] == "Datasheet Summary"
        assert not str(r["value"]).startswith("=")


def test_precision_and_mode_labels_preserved(wb):
    attrs = {r["attribute"] for r in rows(wb, "Specifications")}
    for a in ("Max AI Performance, Super mode (TOPS)", "Max FP4 AI Performance (TFLOPS)",
              "AI Performance Basis", "Power Envelope, Super mode"):
        assert a in attrs
    vals = {r["value"] for r in rows(wb, "Specifications") if r["attribute"] == "AI Performance Basis"}
    assert "INT8 TOPS (sparse, Base)" in vals and "INT8 TOPS (dense)" in vals


def test_flag_references_resolve(wb):
    ids = {r["flag_id"] for r in rows(wb, "Flags")}
    for r in rows(wb, "Specifications"):
        for f in filter(None, (r["flag_ids"] or "").split(",")):
            assert f in ids
    assert any(r["kind"] == "SYSTEM_VS_MODULE_VALUE" for r in rows(wb, "Flags"))
