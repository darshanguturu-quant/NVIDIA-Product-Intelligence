"""Document management (administrators only, always scoped to their organization)."""
from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.api.deps import Principal, get_tenant, require_admin
from app.core.config import get_settings
from app.core.errors import ApiError
from app.services import documents as docs
from app.services.tenancy import Tenant

router = APIRouter(prefix="/admin", tags=["documents"])


class DocumentPatch(BaseModel):
    archived: bool | None = None
    selected_version: int | None = None


class PublishRequest(BaseModel):
    confirm_removals: bool = False


def _call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except docs.DocumentError as e:
        raise ApiError(e.status, e.code, e.message, e.details) from e


@router.get("/documents")
def documents(p: Principal = Depends(require_admin)):
    return docs.list_documents(p.org_id)


@router.post("/documents", status_code=202, summary="Upload a datasheet PDF (new file or new version)")
def upload(file: UploadFile, background: BackgroundTasks, p: Principal = Depends(require_admin)):
    data = file.file.read(docs.MAX_BYTES + 1)
    doc_id, version = _call(docs.add_version, p.org_id, file.filename or "", data, p.email)
    background.add_task(docs.process, p.org_id, doc_id, version)
    return docs.get_document(p.org_id, doc_id)


@router.post("/documents/import-builtin", status_code=202, summary="Bring the repository datasheets under management")
def import_builtin(background: BackgroundTasks, p: Principal = Depends(require_admin)):
    s = get_settings()
    if p.org_id != s.default_org:
        raise ApiError(403, "NOT_DEFAULT_ORGANIZATION", "Built-in datasheets belong to the default organization.")
    added = _call(docs.import_folder, p.org_id, s.datasheet_folder, p.email)
    for doc_id, version in added:
        background.add_task(docs.process, p.org_id, doc_id, version)
    return {"added": len(added)}


@router.get("/documents/{doc_id}")
def document(doc_id: int, p: Principal = Depends(require_admin)):
    return _call(docs.get_document, p.org_id, doc_id)


@router.patch("/documents/{doc_id}")
def patch(doc_id: int, body: DocumentPatch, p: Principal = Depends(require_admin)):
    return _call(docs.update_document, p.org_id, doc_id, body.archived, body.selected_version)


@router.post("/documents/{doc_id}/reprocess", status_code=202)
def reprocess(doc_id: int, background: BackgroundTasks, version: int | None = None, p: Principal = Depends(require_admin)):
    number = _call(docs.require_version, p.org_id, doc_id, version)
    background.add_task(docs.process, p.org_id, doc_id, number)
    return {"id": doc_id, "version": number, "status": "queued"}


@router.get("/documents/{doc_id}/versions/{version}/file", response_class=FileResponse)
def download(doc_id: int, version: int, p: Principal = Depends(require_admin)):
    path, name = _call(docs.file_path, p.org_id, doc_id, version)
    return FileResponse(path, media_type="application/pdf", filename=name, content_disposition_type="inline")


@router.get("/catalog/preview", summary="What publishing would change (nothing is activated)")
def preview(p: Principal = Depends(require_admin), tenant: Tenant = Depends(get_tenant)):
    return _call(docs.publish, p.org_id, tenant.catalog, dry_run=True)


@router.post("/catalog/publish")
def publish(body: PublishRequest, p: Principal = Depends(require_admin), tenant: Tenant = Depends(get_tenant)):
    return _call(docs.publish, p.org_id, tenant.catalog, confirm_removals=body.confirm_removals)


@router.get("/catalog/snapshots")
def snapshots(p: Principal = Depends(require_admin)):
    return docs.list_snapshots(p.org_id)


@router.post("/catalog/snapshots/{name}/activate", summary="Roll back to a snapshot ('builtin' = repository catalog)")
def activate(name: str, p: Principal = Depends(require_admin)):
    _call(docs.activate_snapshot, p.org_id, name, allow_builtin=p.org_id == get_settings().default_org)
    return {"active": name}
