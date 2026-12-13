"""Analytics come only from recorded events, and stay inside their organization."""
import json

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import accounts, analytics

PW = "correct-horse-battery"


def _login(email):
    c = TestClient(app)
    c.app.state = app.state
    assert c.post("/api/auth/login", json={"email": email, "password": PW}).status_code == 200
    return c


@pytest.fixture(scope="module")
def orgs(client):
    accounts.ensure_default_organization()
    for org in ("umbrella", "stark"):
        accounts.create_organization(org, org.title())
        accounts.create_user(org, f"admin@{org}.test", PW, "admin")
        accounts.create_user(org, f"buyer@{org}.test", PW, "customer")


def test_a_new_organization_has_empty_analytics_not_sample_data(orgs):
    j = _login("admin@stark.test").get("/api/admin/analytics").json()
    assert set(j["activity"].values()) == {0} and j["top_products"] == [] and j["models"] == []
    assert j["latency_ms"] == {"count": 0, "p50": None, "p95": None} and j["catalog"]["completeness"] is None


def test_events_are_counted_for_the_right_organization_only(orgs):
    class Out:
        model = "m"

        def complete(self, *a, **k):
            return json.dumps({"intent": "out_of_scope"})

    buyer = _login("buyer@umbrella.test")
    saved = app.state.llm
    app.state.llm = Out()
    try:
        for _ in range(2):
            assert buyer.post("/api/assistant/chat", json={"message": "Do you sell coffee?"}).status_code == 200
    finally:
        app.state.llm = saved
    buyer.post("/api/search/hybrid", json={"query": "widgets"})
    j = _login("admin@umbrella.test").get("/api/admin/analytics").json()
    assert j["activity"]["chat"] == 2 and j["activity"]["search"] == 1
    assert j["common_questions"] == [{"question": "Do you sell coffee?", "count": 2}]
    assert len(j["unanswered"]) == 2 and j["models"][0]["requests"] == 2 and j["models"][0]["prompt_tokens"] is None
    assert _login("admin@stark.test").get("/api/admin/analytics").json()["activity"]["chat"] == 0


def test_comparison_activity_and_catalog_completeness(orgs, client):
    accounts.create_user("nvidia", "stats@nvidia.test", PW, "admin")
    client.post("/api/compare", json={"product_ids": ["NVIDIA_Jetson_Nano", "NVIDIA_Jetson_TX2"]})
    j = _login("stats@nvidia.test").get("/api/admin/analytics").json()
    assert j["activity"]["compare"] >= 1 and j["catalog"]["products"] == 20 and j["catalog"]["datasheets"] == 20
    assert 0 < j["catalog"]["completeness"] <= 1
    assert "NVIDIA_Jetson_Nano" in [p["product_id"] for p in j["top_products"]] or len(j["top_products"]) == 10


def test_question_text_can_be_switched_off(orgs, monkeypatch):
    monkeypatch.setattr(get_settings(), "analytics_store_questions", False)
    analytics.record("stark", "chat", question="secret project", intent="unclear", grounding="deterministic", answered=False)
    j = _login("admin@stark.test").get("/api/admin/analytics").json()
    assert j["common_questions"] == [] and j["unanswered"][0]["question"] is None


def test_analytics_and_evaluation_are_admin_only(orgs, client):
    assert client.get("/api/admin/analytics").status_code == 401
    buyer = _login("buyer@stark.test")
    assert buyer.get("/api/admin/analytics").status_code == 403
    assert _login("admin@stark.test").get("/api/admin/evaluation").status_code == 404
