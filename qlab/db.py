"""SQLite store — hardware measurements + lab journal entries."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  model TEXT NOT NULL,
  ctx INTEGER,
  kind TEXT NOT NULL,               -- 'vram' | 'speed' | 'custom'
  data TEXT NOT NULL                -- json payload
);
CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  tab TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meas_model ON measurements(model);
"""


class DB:
    def __init__(self, path: Path):
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._con = sqlite3.connect(str(path), check_same_thread=False)
        self._con.row_factory = sqlite3.Row
        with self._con:
            self._con.executescript(SCHEMA)

    def add_measurement(self, model: str, ctx: int | None, kind: str,
                        data: dict) -> int:
        with self._lock, self._con:
            cur = self._con.execute(
                "INSERT INTO measurements(ts,model,ctx,kind,data) VALUES(?,?,?,?,?)",
                (time.time(), model, ctx, kind, json.dumps(data)))
            return cur.lastrowid

    def measurements(self, limit: int = 60) -> list[dict]:
        rows = self._con.execute(
            "SELECT * FROM measurements ORDER BY id DESC LIMIT ?",
            (limit,)).fetchall()
        return [self._row(r) for r in rows]

    def add_journal(self, tab: str, kind: str, data: dict) -> int:
        with self._lock, self._con:
            cur = self._con.execute(
                "INSERT INTO journal(ts,tab,kind,data) VALUES(?,?,?,?)",
                (time.time(), tab, kind, json.dumps(data)))
            return cur.lastrowid

    def journal(self, limit: int = 100) -> list[dict]:
        rows = self._con.execute(
            "SELECT * FROM journal ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [self._row(r) for r in rows]

    @staticmethod
    def _row(r: sqlite3.Row) -> dict:
        d = dict(r)
        try:
            d["data"] = json.loads(d.get("data") or "{}")
        except json.JSONDecodeError:
            pass
        return d
