"""Upload, extraction status, versions, publishing and isolation. Uses the real datasheets when present."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import accounts, ingestion

PW = "correct-horse-battery"
PDFS = get_settings().datasheet_folder
pytestmark = pytest.mark.skipif(not list(PDFS.glob("*.pdf")), reason="datasheet PDFs are not committed")
NANO, TX2 = "NVIDIA_Jetson_Nano_datasheet.pdf", "NVIDIA_Jetson_TX2_datasheet.pdf"


def _login(email):
    c = TestClient(app)
    c.app.state = app.state
    assert c.post("/api/auth/login", json={"email": email, "password": PW}).status_code == 200
    return c


@pytest.fixture(scope="module")
def admins(client):
    accounts.ensure_default_organization()
    for org in ("initech", "hooli"):
        accounts.create_organization(org, org.title())
        accounts.create_user(org, f"admin@{org}.test", PW, "admin")
        accounts.create_user(org, f"buyer@{org}.test", PW, "customer")
    return _login("admin@initech.test"), _login("admin@hooli.test")


def upload(c, name, data):
    return c.post("/api/admin/documents", files={"file": (name, data, "application/pdf")})


def test_every_repository_datasheet_passes_ingestion_screening():
    failures = {p.name: r["problems"] for p in PDFS.glob("*.pdf") if (r := ingestion.extract(p, p.name))["problems"]}
    assert failures == {}


def test_uploads_are_validated(admins):
    a, _ = admins
    assert upload(a, "x.txt", b"%PDF-1.4").status_code == 422
    assert upload(a, "fake.pdf", b"not a pdf").json()["error"]["code"] == "NOT_A_PDF"
    assert upload(a, "big.pdf", b"%PDF-" + b"0" * (10 * 1024 * 1024)).status_code == 413
    buyer = _login("buyer@initech.test")
    assert upload(buyer, NANO, (PDFS / NANO).read_bytes()).status_code == 403


def test_unreadable_pdf_is_reported_as_an_extraction_failure(admins):
    a, _ = admins
    doc = upload(a, "broken.pdf", b"%PDF-1.4 broken").json()
    version = a.get(f"/api/admin/documents/{doc['id']}").json()["versions"][0]
    assert version["status"] == "failed" and version["problems"]
    assert a.get("/api/admin/catalog/preview").status_code == 409
    assert a.post(f"/api/admin/documents/{doc['id']}/reprocess").status_code == 202


def test_upload_publish_version_and_rollback(admins):
    a, b = admins
    data = (PDFS / NANO).read_bytes()
    doc = upload(a, NANO, data).json()
    v = a.get(f"/api/admin/documents/{doc['id']}").json()
    assert v["publish_version"] == 1 and v["versions"][0]["status"] == "extracted" and v["versions"][0]["spec_count"] > 0
    assert upload(a, NANO, data).json()["error"]["code"] == "DUPLICATE_VERSION"
    assert a.get("/api/products").json()["total"] == 0          # nothing is live before publishing

    preview = a.get("/api/admin/catalog/preview").json()
    assert preview["added"] == ["NVIDIA_Jetson_Nano"] and preview["published"] is False
    first = a.post("/api/admin/catalog/publish", json={}).json()
    assert first["published"] is True
    product = a.get("/api/products/NVIDIA_Jetson_Nano").json()
    assert product["specs"][0]["source"]["datasheet"] == NANO and product["specs"][0]["source"]["page"] >= 1
    assert a.get("/api/datasheets/NVIDIA_Jetson_Nano").content[:5] == b"%PDF-"

    # isolation: the other organization sees none of it
    assert b.get("/api/admin/documents").json() == []
    assert b.get(f"/api/admin/documents/{doc['id']}").status_code == 404
    assert b.get(f"/api/admin/documents/{doc['id']}/versions/1/file").status_code == 404
    assert b.patch(f"/api/admin/documents/{doc['id']}", json={"archived": True}).status_code == 404
    assert b.get("/api/products/NVIDIA_Jetson_Nano").status_code == 404
    assert b.post(f"/api/admin/catalog/snapshots/{first['snapshot']}/activate").status_code == 404
    assert b.post("/api/admin/documents/import-builtin").status_code == 403

    # replacing the only document removes a product and needs confirmation
    upload(a, TX2, (PDFS / TX2).read_bytes())
    a.patch(f"/api/admin/documents/{doc['id']}", json={"archived": True})
    refused = a.post("/api/admin/catalog/publish", json={})
    assert refused.status_code == 409 and refused.json()["error"]["details"]["removed"] == ["NVIDIA_Jetson_Nano"]
    assert a.get("/api/products").json()["total"] == 1
    assert a.post("/api/admin/catalog/publish", json={"confirm_removals": True}).status_code == 200
    assert [i["product_id"] for i in a.get("/api/products").json()["items"]] == ["NVIDIA_Jetson_TX2"]

    assert a.post(f"/api/admin/catalog/snapshots/{first['snapshot']}/activate").status_code == 200
    assert [i["product_id"] for i in a.get("/api/products").json()["items"]] == ["NVIDIA_Jetson_Nano"]


def test_default_catalog_file_is_never_overwritten(client, admins):
    original = Path(get_settings().catalog_file).read_bytes()
    accounts.create_user("nvidia", "docs@nvidia.test", PW, "admin")
    n = _login("docs@nvidia.test")
    assert n.post("/api/admin/documents/import-builtin").json()["added"] == 20
    preview = n.get("/api/admin/catalog/preview").json()
    assert preview["removed"] == [] and preview["added"] == [] and preview["changed"] == [] and preview["products"] == 20
    assert Path(get_settings().catalog_file).read_bytes() == original
