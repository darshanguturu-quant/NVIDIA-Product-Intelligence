"""SQLite storage for organizations, users, documents and usage events. One connection per operation."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from app.core.config import get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, assistant_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin','customer')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
"""
_ready: set[Path] = set()


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def data_dir() -> Path:
    s = get_settings()
    return s.resolved(s.app_data_dir)


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    """Commits on success, rolls back on error, always closes."""
    path = data_dir() / "app.db"
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        if path not in _ready or not path.stat().st_size:
            conn.executescript(SCHEMA)
            _ready.add(path)
        with conn:
            yield conn
    finally:
        conn.close()
