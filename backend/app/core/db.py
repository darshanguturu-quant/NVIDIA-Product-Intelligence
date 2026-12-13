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
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), filename TEXT NOT NULL,
  selected_version INTEGER, archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, UNIQUE (org_id, filename));
CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id), version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','processing','extracted','failed')), problems TEXT NOT NULL DEFAULT '[]',
  title TEXT, spec_count INTEGER, flag_count INTEGER, pages INTEGER, sha256 TEXT NOT NULL, uploaded_by TEXT,
  created_at TEXT NOT NULL, processed_at TEXT, UNIQUE (document_id, version));
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, org_id TEXT NOT NULL, ts TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_org_ts ON events (org_id, ts);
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
