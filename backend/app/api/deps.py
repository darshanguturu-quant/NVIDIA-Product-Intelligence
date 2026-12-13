"""Request dependencies: who is calling, and which tenant's data they may see."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from fastapi import Depends, Request

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import read_token
from app.models.domain import Product
from app.services.accounts import user_by_id
from app.services.catalog import Catalog
from app.services.tenancy import Tenant

SESSION_COOKIE = "session"


@dataclass(frozen=True)
class Principal:
    org_id: str
    role: str
    user_id: int | None = None
    email: str | None = None


def get_principal(request: Request) -> Principal:
    """The organization always comes from the signed-in user's record, never from request input."""
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else request.cookies.get(SESSION_COOKIE)
    s = get_settings()
    if token:
        uid = read_token(token)
        user = user_by_id(uid) if uid is not None else None
        if not user:
            raise ApiError(401, "SESSION_INVALID", "Your session has expired or is invalid. Please sign in again.")
        return Principal(user["org_id"], user["role"], user["id"], user["email"])
    if s.auth_mode != "open":
        raise ApiError(401, "AUTH_REQUIRED", "Sign in to continue.")
    return Principal(s.default_org, "customer")     # anonymous visitors see only the default organization


def require_user(p: Principal = Depends(get_principal)) -> Principal:
    if p.user_id is None:
        raise ApiError(401, "AUTH_REQUIRED", "Sign in to continue.")
    return p


def require_admin(p: Principal = Depends(require_user)) -> Principal:
    if p.role != "admin":
        raise ApiError(403, "ADMIN_ONLY", "This action needs an administrator account.")
    return p


def get_tenant(request: Request, p: Principal = Depends(get_principal)) -> Tenant:
    return request.app.state.tenants.get(p.org_id)


def get_catalog(t: Tenant = Depends(get_tenant)) -> Catalog:
    return t.catalog


def get_datasheet_dir(t: Tenant = Depends(get_tenant)) -> Path:
    return t.datasheet_dir


def require_product(catalog: Catalog, product_id: str) -> Product:
    p = catalog.products.get(product_id)
    if not p:
        raise ApiError(404, "PRODUCT_NOT_FOUND", f"No product with id '{product_id}'.",
                       {"valid_ids_hint": "GET /api/products", "product_id": product_id})
    return p
