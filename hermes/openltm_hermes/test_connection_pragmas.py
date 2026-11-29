"""apply_connection_pragmas: busy_timeout matches connect(), WAL always tried, busy match is narrow."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from openltm_hermes import _db


def test_connect_busy_timeout_matches_sqlite_timeout(tmp_path: Path) -> None:
    conn = _db.connect(tmp_path / "openltm.db")
    try:
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == _db.BUSY_TIMEOUT_MS
        assert conn.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
    finally:
        conn.close()


def test_apply_connection_pragmas_tries_wal_even_when_max_retries_is_zero(tmp_path: Path) -> None:
    conn = sqlite3.connect(tmp_path / "t.db")
    try:
        _db.apply_connection_pragmas(conn, max_retries=0)
        assert conn.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == _db.BUSY_TIMEOUT_MS
    finally:
        conn.close()


def test_is_sqlite_busy_is_narrow() -> None:
    assert _db._is_sqlite_busy(sqlite3.OperationalError("database is locked"))
    assert _db._is_sqlite_busy(sqlite3.OperationalError("Database is locked"))
    busy = sqlite3.OperationalError("something else")
    object.__setattr__(busy, "sqlite_errorcode", getattr(sqlite3, "SQLITE_BUSY", 5))
    assert _db._is_sqlite_busy(busy)
    assert not _db._is_sqlite_busy(sqlite3.OperationalError("the worker is busy doing something else"))
    assert not _db._is_sqlite_busy(ValueError("database is locked"))
