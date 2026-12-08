import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "history.db"


def _run(sql, args=(), fetch=False):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(sql, args).fetchall() if fetch else conn.execute(sql, args) and None
        conn.commit()
        return rows
    finally:
        conn.close()


def init():
    DB_PATH.parent.mkdir(exist_ok=True)
    _run(
        """CREATE TABLE IF NOT EXISTS predictions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            smiles TEXT NOT NULL,
            name TEXT,
            model TEXT NOT NULL,
            esol REAL,
            lipo REAL,
            mol_weight REAL
        )"""
    )


def add(smiles, name, model, esol, lipo, mol_weight):
    _run(
        "INSERT INTO predictions (smiles, name, model, esol, lipo, mol_weight) VALUES (?,?,?,?,?,?)",
        (smiles, name, model, esol, lipo, mol_weight),
    )


def recent(limit=200):
    rows = _run("SELECT * FROM predictions ORDER BY id DESC LIMIT ?", (limit,), fetch=True)
    return [dict(r) for r in rows]


def delete(item_id):
    _run("DELETE FROM predictions WHERE id = ?", (item_id,))


def clear():
    _run("DELETE FROM predictions")