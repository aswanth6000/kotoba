#!/usr/bin/env python3
"""Import the prepared word lists into the configured Supabase project."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "wordlists"
BATCH_SIZE = 500


def load_local_env() -> None:
    env_path = ROOT / ".env.local"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip().strip("\"'")
        os.environ.setdefault(key.strip(), value)


def batches(rows: list[dict], size: int = BATCH_SIZE):
    for start in range(0, len(rows), size):
        yield rows[start : start + size]


def upsert_rows(
    project_url: str, service_key: str, table: str, conflict_column: str, rows: list[dict]
) -> None:
    if not rows:
        return
    query = urllib.parse.urlencode({"on_conflict": conflict_column})
    endpoint = f"{project_url.rstrip('/')}/rest/v1/{table}?{query}"
    for index, batch in enumerate(batches(rows), start=1):
        request = urllib.request.Request(
            endpoint,
            data=json.dumps(batch, separators=(",", ":")).encode("utf-8"),
            method="POST",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
                "Prefer": "resolution=merge-duplicates,return=minimal",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                if response.status not in (200, 201, 204):
                    raise RuntimeError(f"Supabase returned HTTP {response.status}")
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")
            raise RuntimeError(
                f"Supabase rejected {table} batch {index}: HTTP {error.code}: {detail}"
            ) from error
        print(f"{table}: uploaded batch {index} ({len(batch)} rows)", flush=True)


def main() -> int:
    load_local_env()
    project_url = os.environ.get("SUPABASE_URL") or os.environ.get(
        "NEXT_PUBLIC_SUPABASE_URL"
    )
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not project_url or not service_key:
        print(
            "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment or .env.local.",
            file=sys.stderr,
        )
        return 2

    manifest = json.loads((DATA / "manifest.json").read_text(encoding="utf-8"))
    union_file = DATA / "by-length" / "all_sources_union"
    source_ids_by_word: dict[str, list[str]] = {}
    for source_id in manifest["datasets"]:
        for source_file in sorted((DATA / "by-length" / source_id).glob("*.txt")):
            for word in source_file.read_text(encoding="utf-8").splitlines():
                source_ids_by_word.setdefault(word, []).append(source_id)

    all_words = sorted(
        word
        for path in union_file.glob("*.txt")
        for word in path.read_text(encoding="utf-8").splitlines()
    )
    guess_rows = [
        {
            "word": word,
            "length": len(word),
            "source_ids": source_ids_by_word.get(word, []),
        }
        for word in all_words
    ]

    answer_file = DATA / "source" / "wordle-reference" / "wordles.json"
    answers = json.loads(answer_file.read_text(encoding="utf-8"))
    if len(answers) != 2309 or len(set(answers)) != 2309:
        raise RuntimeError("The preserved Wordle answer snapshot must contain 2,309 unique words")
    if any(len(word) != 5 or not word.isascii() or not word.isalpha() for word in answers):
        raise RuntimeError("The preserved Wordle answer snapshot contains an invalid entry")

    answer_rows = [
        {"source_order": source_order, "word": word}
        for source_order, word in enumerate(answers)
    ]
    ordered_answers = sorted(
        answer_rows,
        key=lambda row: hashlib.sha256(
            f"kotoba-daily-cycle-v1|{row['word']}".encode("utf-8")
        ).digest(),
    )
    schedule_rows = [
        {"cycle_day": cycle_day, "source_order": row["source_order"]}
        for cycle_day, row in enumerate(ordered_answers)
    ]

    upsert_rows(project_url, service_key, "guess_words", "word", guess_rows)
    upsert_rows(project_url, service_key, "answer_pool", "source_order", answer_rows)
    upsert_rows(project_url, service_key, "daily_schedule", "cycle_day", schedule_rows)
    print(
        f"Imported {len(guess_rows):,} unique guesses, preserved {len(answer_rows):,} answers, "
        f"and scheduled {len(schedule_rows):,} non-repeating daily words."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
