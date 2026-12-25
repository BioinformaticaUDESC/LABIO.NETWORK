import os
from pathlib import Path

import psycopg


database_url = os.getenv("DATABASE_URL", "").strip()
if not database_url:
    raise RuntimeError("DATABASE_URL is required")

root = Path(__file__).resolve().parent
scripts = [root / "init.sql", *sorted((root / "migrations").glob("*.sql"))]

with psycopg.connect(database_url) as connection:
    connection.autocommit = True
    for script in scripts:
        print(f"[LABIO MIGRATION] {script.name}")
        connection.execute(script.read_text(encoding="utf-8"))

print("[LABIO MIGRATION] complete")
