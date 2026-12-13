from __future__ import annotations

import threading
import time
from collections import deque

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import SESSION_COOKIE, Principal, get_principal
from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import MIN_PASSWORD, issue_token
from app.services import accounts

router = APIRouter(prefix="/auth", tags=["auth"])

WINDOW_S, MAX_FAILURES = 300, 5
_failures: dict[str, deque] = {}       # only keys with recent failures are kept
_lock = threading.Lock()


SIGNUP_WINDOW_S, MAX_SIGNUPS = 3600, 10
_signups: dict[str, deque] = {}


def _limit_signups(client: str) -> None:
    with _lock:
        q = _signups.setdefault(client, deque())
        while q and q[0] < time.monotonic() - SIGNUP_WINDOW_S:
            q.popleft()
        if len(q) >= MAX_SIGNUPS:
            raise ApiError(429, "TOO_MANY_ATTEMPTS", "Too many new accounts from this address. Try again later.")
        q.append(time.monotonic())


def _signup_open() -> bool:
    """Never in sign-in-only mode: open registration would let anyone past it."""
    s = get_settings()
    return s.signup_enabled and s.auth_mode == "open"


def _throttle(key: str, record_failure: bool = False) -> None:
    with _lock:
        q = _failures.get(key, deque())
        while q and q[0] < time.monotonic() - WINDOW_S:
            q.popleft()
        if record_failure:
            q.append(time.monotonic())
            _failures[key] = q
        elif not q:
            _failures.pop(key, None)
        elif len(q) >= MAX_FAILURES:
            raise ApiError(429, "TOO_MANY_ATTEMPTS", "Too many failed sign-ins. Try again in a few minutes.")


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


class SignupRequest(BaseModel):
    """No role or organization fields: self-service accounts are always customers of the default organization."""
    email: str = Field(max_length=254)
    password: str = Field(min_length=MIN_PASSWORD, max_length=200)


class Me(BaseModel):
    authenticated: bool
    email: str | None = None
    role: str
    org_id: str
    org_name: str
    is_default_org: bool
    assistant: accounts.AssistantSettings
    auth_mode: str
    signup_enabled: bool


def _me(p: Principal) -> Me:
    s = get_settings()
    org = accounts.organization(p.org_id) if p.user_id is not None else None
    return Me(authenticated=p.user_id is not None, email=p.email, role=p.role, org_id=p.org_id, is_default_org=p.org_id == s.default_org,
              org_name=org["name"] if org else s.default_org_name,
              assistant=org["assistant"] if org else accounts.AssistantSettings(), auth_mode=s.auth_mode,
              signup_enabled=_signup_open())


@router.post("/login", response_model=Me, summary="Sign in (sets an HttpOnly session cookie)")
def login(body: LoginRequest, request: Request, response: Response):
    key = f"{request.client.host if request.client else '?'}|{body.email.strip().lower()}"
    _throttle(key)
    user = accounts.authenticate(body.email, body.password)
    if not user:
        _throttle(key, record_failure=True)
        raise ApiError(401, "BAD_CREDENTIALS", "Email or password is incorrect.")
    return _start_session(user, response)


@router.post("/signup", response_model=Me, status_code=201, summary="Create a customer account and sign in")
def signup(body: SignupRequest, request: Request, response: Response):
    if not _signup_open():
        raise ApiError(403, "SIGNUP_DISABLED", "Sign-up is not available. Ask your administrator for an account.")
    _limit_signups(request.client.host if request.client else "?")
    accounts.ensure_default_organization()
    try:
        user = accounts.create_user(get_settings().default_org, body.email, body.password, "customer")
    except ValueError as e:
        raise ApiError(422, "SIGNUP_REJECTED", str(e)) from e
    return _start_session(user, response)


def _start_session(user: dict, response: Response) -> Me:
    s = get_settings()
    ttl = s.session_ttl_hours * 3600
    response.set_cookie(SESSION_COOKIE, issue_token(user["id"], ttl), max_age=ttl, httponly=True, samesite="strict",
                        secure=s.cookie_secure, path="/")
    return _me(Principal(user["org_id"], user["role"], user["id"], user["email"]))


@router.post("/logout", summary="Sign out")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me", response_model=Me, summary="Current identity")
def me(p: Principal = Depends(get_principal)):
    return _me(p)
