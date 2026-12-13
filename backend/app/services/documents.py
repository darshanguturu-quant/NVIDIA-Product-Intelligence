"""Per-organization document versions and catalog publishing."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.core.db import connect, now
from app.services import ingestion
from app.services.catalog import Catalog
from app.services.tenancy import published_dir, tenant_dir

MAX_BYTES = 10 * 1024 * 1024
FILENAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,150}\.pdf$", re.I)
_publish_lock = threading.Lock()


class DocumentError(Exception):
    def __init__(self, status: int, code: str, message: str, details: object | None = None):
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


def _path(org_id: str, doc_id: int, version: int) -> Path:
    return tenant_dir(org_id) / "documents" / str(doc_id) / f"v{version}.pdf"


def _document(c, org_id: str, doc_id: int):
    """Every lookup is scoped by organization; another tenant's id is simply 'not found'."""
    row = c.execute("SELECT * FROM documents WHERE id=? AND org_id=?", (doc_id, org_id)).fetchone()
    if not row:
        raise DocumentError(404, "DOCUMENT_NOT_FOUND", "No such document in your organization.")
    return row


def _view(c, doc) -> dict:
    rows = c.execute("SELECT * FROM document_versions WHERE document_id=? ORDER BY version DESC", (doc["id"],)).fetchall()
    versions = [{"version": r["version"], "status": r["status"], "problems": json.loads(r["problems"]), "title": r["title"],
                 "spec_count": r["spec_count"], "flag_count": r["flag_count"], "pages": r["pages"],
                 "uploaded_by": r["uploaded_by"], "created_at": r["created_at"], "processed_at": r["processed_at"]}
                for r in rows]
    usable = [v["version"] for v in versions if v["status"] == "extracted"]
    chosen = doc["selected_version"] if doc["selected_version"] in usable else max(usable, default=None)
    return {"id": doc["id"], "filename": doc["filename"], "archived": bool(doc["archived"]), "created_at": doc["created_at"],
            "publish_version": None if doc["archived"] else chosen, "versions": versions}


def list_documents(org_id: str) -> list[dict]:
    with connect() as c:
        return [_view(c, d) for d in c.execute("SELECT * FROM documents WHERE org_id=? ORDER BY filename", (org_id,))]


def get_document(org_id: str, doc_id: int) -> dict:
    with connect() as c:
        return _view(c, _document(c, org_id, doc_id))


def file_path(org_id: str, doc_id: int, version: int) -> tuple[Path, str]:
    with connect() as c:
        doc = _document(c, org_id, doc_id)
    path = _path(org_id, doc_id, version)
    if not path.is_file():
        raise DocumentError(404, "VERSION_NOT_FOUND", "No such document version.")
    return path, doc["filename"]


def add_version(org_id: str, filename: str, data: bytes, uploaded_by: str) -> tuple[int, int]:
    """Store an upload as a new version (status queued). Returns (document id, version)."""
    name = Path(filename.replace("\\", "/")).name
    if not FILENAME.match(name):
        raise DocumentError(422, "INVALID_FILENAME", "File name must end in .pdf and use letters, digits, spaces, . _ - ( ).")
    if len(data) > MAX_BYTES:
        raise DocumentError(413, "FILE_TOO_LARGE", f"PDFs are limited to {MAX_BYTES // (1024 * 1024)} MB.")
    if not data.startswith(b"%PDF-"):
        raise DocumentError(422, "NOT_A_PDF", "The file is not a PDF.")
    digest = hashlib.sha256(data).hexdigest()
    with connect() as c:
        c.execute("INSERT OR IGNORE INTO documents (org_id, filename, created_at) VALUES (?,?,?)", (org_id, name, now()))
        doc = c.execute("SELECT * FROM documents WHERE org_id=? AND filename=?", (org_id, name)).fetchone()
        last = c.execute("SELECT * FROM document_versions WHERE document_id=? ORDER BY version DESC LIMIT 1", (doc["id"],)).fetchone()
        if last and last["sha256"] == digest:
            raise DocumentError(409, "DUPLICATE_VERSION", "This file is identical to the latest version.")
        version = (last["version"] if last else 0) + 1
        path = _path(org_id, doc["id"], version)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        c.execute("INSERT INTO document_versions (document_id, version, status, sha256, uploaded_by, created_at) "
                  "VALUES (?,?,'queued',?,?,?)", (doc["id"], version, digest, uploaded_by, now()))
        c.execute("UPDATE documents SET archived=0, selected_version=NULL WHERE id=?", (doc["id"],))
    return doc["id"], version


def process(org_id: str, doc_id: int, version: int) -> None:
    """Run extraction and record the outcome. Safe to call again (reprocess)."""
    with connect() as c:
        doc = _document(c, org_id, doc_id)
        c.execute("UPDATE document_versions SET status='processing' WHERE document_id=? AND version=?", (doc_id, version))
    p = ingestion.extract(_path(org_id, doc_id, version), doc["filename"])
    ok = not p["problems"]
    with connect() as c:
        c.execute("UPDATE document_versions SET status=?, problems=?, title=?, spec_count=?, flag_count=?, pages=?, "
                  "processed_at=? WHERE document_id=? AND version=?",
                  ("extracted" if ok else "failed", json.dumps(p["problems"]), p["title"],
                   len(p["rows"]) if ok else None, len(p.get("flags", [])) if ok else None, p["pages"], now(), doc_id, version))


def require_version(org_id: str, doc_id: int, version: int | None = None) -> int:
    doc = get_document(org_id, doc_id)
    numbers = [v["version"] for v in doc["versions"]]
    wanted = version if version is not None else max(numbers, default=None)
    if wanted not in numbers:
        raise DocumentError(404, "VERSION_NOT_FOUND", "No such document version.")
    return wanted


def update_document(org_id: str, doc_id: int, archived: bool | None, selected_version: int | None) -> dict:
    with connect() as c:
        doc = _document(c, org_id, doc_id)
        if selected_version is not None:
            row = c.execute("SELECT status FROM document_versions WHERE document_id=? AND version=?",
                            (doc["id"], selected_version)).fetchone()
            if not row or row["status"] != "extracted":
                raise DocumentError(422, "VERSION_NOT_USABLE", "Only a successfully extracted version can be selected.")
            c.execute("UPDATE documents SET selected_version=? WHERE id=?", (selected_version, doc["id"]))
        if archived is not None:
            c.execute("UPDATE documents SET archived=? WHERE id=?", (int(archived), doc["id"]))
    return get_document(org_id, doc_id)


def import_folder(org_id: str, folder: Path, uploaded_by: str) -> list[tuple[int, int]]:
    """Register existing PDFs as documents (used to bring the built-in datasheets under management)."""
    added = []
    for pdf in sorted(folder.glob("*.pdf")):
        try:
            added.append(add_version(org_id, pdf.name, pdf.read_bytes(), uploaded_by))
        except DocumentError as e:
            if e.code != "DUPLICATE_VERSION":
                raise
    return added


def _diff(old: Catalog, new: Catalog) -> dict:
    rows = lambda p: sorted((s.spec_type, s.attribute, s.value or "", s.page) for s in p.specs)
    a, b = old.products, new.products
    return {"added": sorted(set(b) - set(a)), "removed": sorted(set(a) - set(b)),
            "changed": sorted(i for i in set(a) & set(b) if rows(a[i]) != rows(b[i])),
            "products": len(b)}


def _activate(org_id: str, name: str | None) -> None:
    pointer = tenant_dir(org_id) / "active.txt"
    if name is None:
        pointer.unlink(missing_ok=True)
        return
    tmp = pointer.with_suffix(".tmp")
    tmp.write_text(name, encoding="ascii")
    os.replace(tmp, pointer)        # atomic: readers see the old or the new catalog, never half of one


def publish(org_id: str, current: Catalog, *, confirm_removals: bool = False, dry_run: bool = False) -> dict:
    """Build a catalog snapshot from the selected document versions; activate it unless dry_run."""
    with _publish_lock:
        chosen = [(d, d["publish_version"]) for d in list_documents(org_id) if d["publish_version"]]
        if not chosen:
            raise DocumentError(409, "NOTHING_TO_PUBLISH", "There are no successfully extracted documents.")
        products = [(ingestion.extract(_path(org_id, d["id"], v), d["filename"]), _path(org_id, d["id"], v)) for d, v in chosen]
        failed = [p["file"] for p, _ in products if p["problems"]]
        if failed:
            raise DocumentError(409, "EXTRACTION_FAILED", "Some selected versions no longer extract cleanly.", {"files": failed})
        name = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S") + "-" + uuid.uuid4().hex[:6]
        snap = tenant_dir(org_id) / "snapshots" / name
        keep = False
        try:
            (snap / "datasheets").mkdir(parents=True)
            builder = ingestion.builder()
            builder.cross_flags([p for p, _ in products])
            builder.write_workbook([p for p, _ in products], snap / "catalog.xlsx")
            for p, source in products:
                shutil.copyfile(source, snap / "datasheets" / p["file"])
            new = Catalog.load(snap / "catalog.xlsx")            # validate before anything goes live
            diff = _diff(current, new)
            if dry_run:
                return {**diff, "published": False, "snapshot": None}
            if diff["removed"] and not confirm_removals:
                raise DocumentError(409, "PUBLISH_REMOVES_PRODUCTS",
                                    f"Publishing would remove {len(diff['removed'])} product(s). Confirm to continue.", diff)
            (snap / "summary.json").write_text(json.dumps({**diff, "created_at": now()}), encoding="utf-8")
            _activate(org_id, name)
            keep = True
            return {**diff, "published": True, "snapshot": name}
        finally:
            if not keep:
                shutil.rmtree(snap, ignore_errors=True)


def list_snapshots(org_id: str) -> list[dict]:
    root, active = tenant_dir(org_id) / "snapshots", published_dir(org_id)
    out = []
    for d in sorted(root.glob("*"), reverse=True) if root.is_dir() else []:
        summary = d / "summary.json"
        if summary.is_file():
            out.append({"name": d.name, "active": active == d, **json.loads(summary.read_text(encoding="utf-8"))})
    return out


def activate_snapshot(org_id: str, name: str, *, allow_builtin: bool) -> None:
    if name == "builtin" and allow_builtin:
        _activate(org_id, None)
        return
    if name not in {s["name"] for s in list_snapshots(org_id)}:      # also rejects path tricks
        raise DocumentError(404, "SNAPSHOT_NOT_FOUND", "No such catalog snapshot.")
    _activate(org_id, name)
