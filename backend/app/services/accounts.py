"""Organizations and users."""
from __future__ import annotations

import json
import re
import sqlite3

from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.db import connect, now
from app.core.security import hash_password, verify_password
from app.services.guardrails import screen

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,39}$")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ROLES = ("admin", "customer")


class AssistantSettings(BaseModel):
    """Per-organization assistant configuration (set by that organization's admins)."""
    name: str = Field("", max_length=60)
    greeting: str = Field("", max_length=300)
    scope_note: str = Field("", max_length=600, description="What the catalog covers; given to the model as context")
    out_of_scope_reply: str = Field("", max_length=400)


def check_settings(s: AssistantSettings) -> AssistantSettings:
    bad = sorted({r for v in s.model_dump().values() for r in screen(v)})
    if bad:
        raise ValueError(f"Assistant settings contain disallowed instructions: {', '.join(bad)}")
    return s


def create_organization(org_id: str, name: str) -> None:
    if not SLUG.match(org_id):
        raise ValueError("Organization id must be 2-40 characters: a-z, 0-9, '-'.")
    if not name.strip():
        raise ValueError("Organization name is required.")
    with connect() as c:
        try:
            c.execute("INSERT INTO organizations (id, name, created_at) VALUES (?,?,?)", (org_id, name.strip()[:80], now()))
        except sqlite3.IntegrityError as e:
            raise ValueError(f"Organization '{org_id}' already exists.") from e


def ensure_default_organization() -> None:
    s = get_settings()
    with connect() as c:
        c.execute("INSERT OR IGNORE INTO organizations (id, name, created_at) VALUES (?,?,?)",
                  (s.default_org, s.default_org_name, now()))


def organization(org_id: str) -> dict | None:
    with connect() as c:
        row = c.execute("SELECT * FROM organizations WHERE id=?", (org_id,)).fetchone()
    if not row:
        return None
    return {"id": row["id"], "name": row["name"], "assistant": AssistantSettings(**json.loads(row["assistant_json"]))}


def save_assistant_settings(org_id: str, settings: AssistantSettings) -> None:
    check_settings(settings)
    with connect() as c:
        c.execute("UPDATE organizations SET assistant_json=? WHERE id=?", (settings.model_dump_json(), org_id))


def _public(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "org_id": row["org_id"], "email": row["email"], "role": row["role"], "active": bool(row["active"])}


def create_user(org_id: str, email: str, password: str, role: str) -> dict:
    email = email.strip().lower()
    if not EMAIL.match(email):
        raise ValueError("A valid email address is required.")
    if role not in ROLES:
        raise ValueError("Role must be 'admin' or 'customer'.")
    hashed = hash_password(password)
    with connect() as c:
        if not c.execute("SELECT 1 FROM organizations WHERE id=?", (org_id,)).fetchone():
            raise ValueError(f"Organization '{org_id}' does not exist.")
        try:
            cur = c.execute("INSERT INTO users (org_id,email,password_hash,role,created_at) VALUES (?,?,?,?,?)",
                            (org_id, email, hashed, role, now()))
        except sqlite3.IntegrityError as e:
            raise ValueError("That email address is already registered.") from e
        return _public(c.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone())


_DUMMY = hash_password("timing-equaliser-only")


def authenticate(email: str, password: str) -> dict | None:
    with connect() as c:
        row = c.execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    ok = verify_password(password, row["password_hash"] if row else _DUMMY)   # same work whether or not the user exists
    return _public(row) if row and ok and row["active"] else None


def user_by_id(user_id: int) -> dict | None:
    with connect() as c:
        row = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return _public(row) if row and row["active"] else None


def list_users(org_id: str) -> list[dict]:
    with connect() as c:
        return [_public(r) for r in c.execute("SELECT * FROM users WHERE org_id=? ORDER BY email", (org_id,))]


def update_user(org_id: str, user_id: int, role: str | None, active: bool | None) -> dict | None:
    """Scoped by organization: an admin cannot touch another organization's user."""
    if role is not None and role not in ROLES:
        raise ValueError("Role must be 'admin' or 'customer'.")
    with connect() as c:
        if not c.execute("SELECT 1 FROM users WHERE id=? AND org_id=?", (user_id, org_id)).fetchone():
            return None
        if role is not None:
            c.execute("UPDATE users SET role=? WHERE id=?", (role, user_id))
        if active is not None:
            c.execute("UPDATE users SET active=? WHERE id=?", (int(active), user_id))
        return _public(c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())
