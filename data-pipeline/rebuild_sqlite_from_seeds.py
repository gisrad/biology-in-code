"""Rebuild backend/data/bio_v2.sqlite deterministically from committed D1 schema & seed SQL files."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
WORKER_DIR = PROJECT_ROOT / "worker"
SQLITE_PATH = PROJECT_ROOT / "backend" / "data" / "bio_v2.sqlite"


def main() -> int:
    schema_path = WORKER_DIR / "schema.sql"
    if not schema_path.is_file():
        print(f"ERROR: Missing schema file: {schema_path}", file=sys.stderr)
        return 1

    seed_paths = sorted(WORKER_DIR.glob("seed_*.sql"))
    if not seed_paths:
        print(f"ERROR: No seed_*.sql files found in {WORKER_DIR}", file=sys.stderr)
        return 1

    SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
    if SQLITE_PATH.exists():
        SQLITE_PATH.unlink()

    con = sqlite3.connect(SQLITE_PATH)
    try:
        con.executescript(schema_path.read_text(encoding="utf-8"))
        for seed_path in seed_paths:
            con.executescript(seed_path.read_text(encoding="utf-8"))
        con.commit()

        counts = {}
        for table in ("species", "occurrences", "h3_cells", "genomic_labs", "brin_datasets"):
            counts[table] = con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
    finally:
        con.close()

    summary = ", ".join(f"{k}={v}" for k, v in counts.items())
    print(f"Rebuilt {SQLITE_PATH} ({SQLITE_PATH.stat().st_size:,} bytes): {summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
