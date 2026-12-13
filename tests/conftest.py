import os
import tempfile

# Keep test runs away from the real data folder and skip loading embedding weights.
os.environ.setdefault("APP_DATA_DIR", tempfile.mkdtemp(prefix="fde-test-"))
os.environ.setdefault("EMBEDDINGS", "off")
os.environ.setdefault("AUTH_MODE", "open")

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services.catalog import Catalog


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def catalog():
    return Catalog.load(get_settings().catalog_file)


def ids(resp_json):
    return [i["product_id"] for i in resp_json["items"]]
