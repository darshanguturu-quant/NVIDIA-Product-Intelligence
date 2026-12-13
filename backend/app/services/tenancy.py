"""Tenant resolution: which catalog and datasheet folder an organization sees. Nothing is shared between tenants."""
from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

from app.core.config import get_settings
from app.core.db import data_dir
from app.services.catalog import Catalog


@dataclass(frozen=True)
class Tenant:
    org_id: str
    catalog: Catalog
    datasheet_dir: Path


def tenant_dir(org_id: str) -> Path:
    return data_dir() / "orgs" / org_id


def published_dir(org_id: str) -> Path | None:
    """The active published snapshot (catalog.xlsx + datasheets/), if this organization has published one."""
    pointer = tenant_dir(org_id) / "active.txt"
    if not pointer.is_file():
        return None
    return tenant_dir(org_id) / "snapshots" / pointer.read_text(encoding="ascii").strip()


class TenantRegistry:
    def __init__(self, builtin: Catalog):
        self.builtin = builtin                       # the repository catalog, owned by the default organization
        self._cache: dict[str, tuple[str, Tenant]] = {}
        self._lock = threading.Lock()

    def get(self, org_id: str) -> Tenant:
        s = get_settings()
        snap = published_dir(org_id)
        key = str(snap)
        with self._lock:
            hit = self._cache.get(org_id)
            if hit and hit[0] == key:
                return hit[1]
            if snap:
                t = Tenant(org_id, Catalog.load(snap / "catalog.xlsx"), snap / "datasheets")
            elif org_id == s.default_org:
                t = Tenant(org_id, self.builtin, s.datasheet_folder)
            else:                                    # a new organization starts empty - never with someone else's data
                t = Tenant(org_id, Catalog({}, {}, tenant_dir(org_id) / "catalog.xlsx"), tenant_dir(org_id) / "datasheets")
            self._cache[org_id] = (key, t)
            return t
