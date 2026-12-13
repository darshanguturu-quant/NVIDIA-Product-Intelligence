"""One company's whole journey through the public API, with a second company watching for leaks."""
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import accounts

PW = "correct-horse-battery"
PDFS = get_settings().datasheet_folder
SYSTEM, MODULE = "Neousys_NRU_120S_datasheet.pdf", "NVIDIA_Jetson_AGX_Xavier_32GB_datasheet.pdf"
pytestmark = pytest.mark.skipif(not (PDFS / SYSTEM).is_file(), reason="datasheet PDFs are not committed")


def _login(email):
    c = TestClient(app)
    c.app.state = app.state
    assert c.post("/api/auth/login", json={"email": email, "password": PW}).status_code == 200
    return c


def test_onboard_publish_discover_ask_and_measure(client):
    accounts.ensure_default_organization()
    for org in ("wayne", "oscorp"):
        accounts.create_organization(org, org.title())
        accounts.create_user(org, f"admin@{org}.test", PW, "admin")
        accounts.create_user(org, f"buyer@{org}.test", PW, "customer")
    admin, buyer, rival = _login("admin@wayne.test"), _login("buyer@wayne.test"), _login("admin@oscorp.test")

    for name in (SYSTEM, MODULE):
        assert admin.post("/api/admin/documents", files={"file": (name, (PDFS / name).read_bytes(), "application/pdf")}).status_code == 202
    assert admin.post("/api/admin/catalog/publish", json={}).json()["products"] == 2

    hits = buyer.post("/api/search/hybrid", json={"query": "rugged system"}).json()["hits"]
    assert hits and {h["product"]["product_id"] for h in hits} <= {"Neousys_NRU_120S", "NVIDIA_Jetson_AGX_Xavier_32GB"}

    answer = buyer.post("/api/assistant/chat", json={"message": "Is the NRU-120S compatible with Jetson AGX Xavier 32GB?"}).json()
    assert "lists this module" in answer["answer"] and answer["sources"]
    source = answer["sources"][0]
    pdf = buyer.get(f"/api/datasheets/{source['product_id']}")
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"          # the citation resolves to the uploaded file

    buyer.post("/api/compare", json={"product_ids": ["Neousys_NRU_120S", "NVIDIA_Jetson_AGX_Xavier_32GB"]})
    stats = admin.get("/api/admin/analytics").json()
    assert (stats["activity"]["chat"], stats["activity"]["search"], stats["activity"]["compare"]) == (1, 1, 1)
    assert stats["catalog"]["products"] == 2

    assert rival.get("/api/products").json()["total"] == 0
    assert rival.get(f"/api/datasheets/{source['product_id']}").status_code == 404
    assert rival.get("/api/admin/analytics").json()["activity"]["chat"] == 0
