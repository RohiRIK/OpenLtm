"""The database holds plain-text memories: only its owner may read it."""
import os
import stat

import pytest

from openltm_hermes._db import connect

pytestmark = pytest.mark.skipif(os.name == "nt", reason="POSIX modes")


def _mode(path):
    return stat.S_IMODE(path.stat().st_mode)


def test_new_database_is_private(tmp_path, monkeypatch):
    monkeypatch.delenv("LTM_DB_SHARED", raising=False)
    db = tmp_path / "openltm.db"
    connect(db).close()
    assert _mode(db) == 0o600


def test_existing_database_and_backups_are_tightened(tmp_path, monkeypatch):
    monkeypatch.delenv("LTM_DB_SHARED", raising=False)
    db, backup = tmp_path / "openltm.db", tmp_path / "openltm.db.bak-1"
    for f in (db, backup):
        f.touch()
        f.chmod(0o644)
    connect(db).close()
    assert (_mode(db), _mode(backup)) == (0o600, 0o600)


def test_shared_opt_out(tmp_path, monkeypatch):
    monkeypatch.setenv("LTM_DB_SHARED", "1")
    db = tmp_path / "openltm.db"
    db.touch()
    db.chmod(0o660)
    connect(db).close()
    assert _mode(db) == 0o660
