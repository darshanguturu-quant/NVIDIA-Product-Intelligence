"""Organization administration. Every handler is scoped to the administrator's own organization."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import Principal, require_admin
from app.core.errors import ApiError
from app.services import accounts

router = APIRouter(prefix="/admin", tags=["admin"])


class NewUser(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=10, max_length=200)
    role: str = "customer"


class UserPatch(BaseModel):
    role: str | None = None
    active: bool | None = None


def _bad(e: ValueError) -> ApiError:
    return ApiError(422, "INVALID_REQUEST", str(e))


@router.get("/users")
def users(p: Principal = Depends(require_admin)):
    return accounts.list_users(p.org_id)


@router.post("/users", status_code=201)
def add_user(body: NewUser, p: Principal = Depends(require_admin)):
    try:
        return accounts.create_user(p.org_id, body.email, body.password, body.role)
    except ValueError as e:
        raise _bad(e) from e


@router.patch("/users/{user_id}")
def patch_user(user_id: int, body: UserPatch, p: Principal = Depends(require_admin)):
    if user_id == p.user_id and (body.active is False or body.role == "customer"):
        raise ApiError(422, "SELF_LOCKOUT", "You cannot deactivate or demote your own account.")
    try:
        user = accounts.update_user(p.org_id, user_id, body.role, body.active)
    except ValueError as e:
        raise _bad(e) from e
    if not user:
        raise ApiError(404, "USER_NOT_FOUND", "No such user in your organization.")
    return user


@router.put("/assistant-settings", response_model=accounts.AssistantSettings)
def set_assistant(body: accounts.AssistantSettings, p: Principal = Depends(require_admin)):
    try:
        accounts.save_assistant_settings(p.org_id, body)
    except ValueError as e:
        raise _bad(e) from e
    return body
