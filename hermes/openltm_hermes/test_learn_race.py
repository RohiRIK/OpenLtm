"""Two processes storing the same text at once: the second one reinforces."""

import sqlite3

import pytest

from openltm_hermes import _db


class _RacingConnection(sqlite3.Connection):
    """Lets another connection store the row right after learn() looked it up."""

    rival = None

    def execute(self, sql, *args):
        if self.rival and sql.lstrip().startswith("INSERT INTO memories"):
            rival, self.rival = self.rival, None
            rival()
        return super().execute(sql, *args)


@pytest.fixture
def db_path(tmp_path):
    path = tmp_path / "ltm.db"
    conn = _db.connect(path)
    _db.init_schema(conn)
    conn.close()
    return path


def test_same_text_stored_by_another_process_is_reinforced(db_path):
    text = "The cedar ledger tracks warehouse stock."
    conn = sqlite3.connect(str(db_path), factory=_RacingConnection)
    conn.row_factory = sqlite3.Row

    def rival():
        other = _db.connect(db_path)
        _db.learn(other, text, category="pattern")
        other.close()

    conn.rival = rival
    result = _db.learn(conn, text, category="pattern")

    assert result["action"] == "reinforced"
    assert result["confirm_count"] == 2
    assert conn.execute("SELECT COUNT(*) FROM memories").fetchone()[0] == 1
    conn.close()
