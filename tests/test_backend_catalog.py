import openpyxl
import pytest

from app.core.errors import CatalogError
from app.services.catalog import Catalog
from app.services.parsing import parse_basis, parse_quantity


def test_catalog_loads_expected_counts(catalog):
    assert len(catalog.products) == 20
    assert catalog.spec_count == 486
    assert len(catalog.flags) == 40
    assert all(p.summary and p.specs for p in catalog.products.values())


def test_every_spec_has_source(catalog):
    for s in catalog.specs.values():
        assert s.source_pdf.endswith(".pdf") and s.page >= 1


@pytest.mark.parametrize("pid,cat", [
    ("NVIDIA_Jetson_Orin_NX_16GB", "module"), ("NVIDIA_IGX_T5000", "module"),
    ("NVIDIA_Jetson_Orin_Nano_Super_Developer_Kit", "developer_kit"), ("NVIDIA_IGX_Orin_700", "board_kit"),
    ("Vecow_EAC_2100", "system"), ("Neousys_NRU_120S", "system")])
def test_category_derivation(catalog, pid, cat):
    assert catalog.products[pid].category == cat


def test_ai_basis_resolution(catalog):
    f = {x.spec.attribute: x for x in catalog.products["NVIDIA_Jetson_AGX_Orin_32GB"].figures}
    assert f["Max AI Performance (TOPS)"].basis.source == "table"
    assert f["Max AI Performance (TOPS)"].basis.sparsity == "sparse"
    assert f["Max AI Performance, Super mode (TOPS)"].basis.source == "unstated"  # table basis covers Base only
    o64 = catalog.products["NVIDIA_Jetson_AGX_Orin_64GB"].figures[0]
    assert (o64.basis.precision, o64.basis.sparsity, o64.basis.source) == ("INT8", "sparse", "summary")
    thor = {x.metric: x for x in catalog.products["NVIDIA_Jetson_AGX_Thor_T5000"].figures}
    assert thor["AI_TOPS"].basis.source == "unstated"
    assert thor["FP4_TFLOPS"].basis.precision == "FP4"


def test_parse_quantity_and_basis():
    q = parse_quantity("10–25 W")
    assert (q.low, q.high, q.unit) == (10, 25, "W")
    q = parse_quantity("-25 °C")
    assert (q.low, q.unit) == (-25, "°C")
    assert parse_quantity("1,705 TOPS").high == 1705
    assert parse_quantity("Yes") is None
    assert parse_basis("INT8 TOPS (sparse, Base)") == ("INT8", "sparse", "base")


def _write(tmp_path, mutate=None):
    wb = openpyxl.Workbook()
    wb.active.title = "Products"
    wb["Products"].append(["product_id", "product_name", "source_pdf", "pages", "datasheet_summary"])
    wb["Products"].append(["p1", "P1", "p1.pdf", 1, "sum"])
    wb.create_sheet("Specifications").append(["spec_id", "product_id", "spec_type", "attribute", "value", "source_pdf", "page", "flag_ids"])
    wb["Specifications"].append(["S1", "p1", "Memory", "Memory", "8 GB", "p1.pdf", 1, None])
    wb.create_sheet("Flags").append(["flag_id", "product_id", "severity", "kind", "attribute", "message", "source_pdf", "page"])
    if mutate:
        mutate(wb)
    path = tmp_path / "c.xlsx"
    wb.save(path)
    return path


def test_loader_accepts_minimal_valid_catalog(tmp_path):
    c = Catalog.load(_write(tmp_path))
    assert c.products["p1"].value("Memory") == "8 GB"


def test_loader_rejects_missing_file(tmp_path):
    with pytest.raises(CatalogError):
        Catalog.load(tmp_path / "nope.xlsx")


def test_loader_rejects_missing_sheet(tmp_path):
    with pytest.raises(CatalogError, match="Flags"):
        Catalog.load(_write(tmp_path, lambda wb: wb.remove(wb["Flags"])))


def test_loader_rejects_missing_column(tmp_path):
    def m(wb):
        wb["Specifications"].delete_cols(6)  # source_pdf
    with pytest.raises(CatalogError, match="missing columns"):
        Catalog.load(_write(tmp_path, m))


def test_loader_rejects_orphan_spec_and_unknown_flag(tmp_path):
    with pytest.raises(CatalogError, match="unknown product"):
        Catalog.load(_write(tmp_path, lambda wb: wb["Specifications"].append(["S2", "ghost", "x", "a", "v", "g.pdf", 1, None])))
    with pytest.raises(CatalogError, match="unknown flags"):
        Catalog.load(_write(tmp_path, lambda wb: wb["Specifications"].append(["S2", "p1", "x", "a", "v", "p1.pdf", 1, "F9"])))


def test_loader_rejects_corrupt_file(tmp_path):
    p = tmp_path / "bad.xlsx"
    p.write_text("not an xlsx")
    with pytest.raises(CatalogError):
        Catalog.load(p)
