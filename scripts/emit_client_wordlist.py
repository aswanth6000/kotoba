#!/usr/bin/env python3
"""Emit Kotoba's versioned five-letter guess list into the public directory."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "wordlists" / "by-length" / "all_sources_union" / "5.txt"
TARGET = ROOT / "public" / "kotoba-guesses-5-14478.txt"
EXPECTED_COUNT = 14_478
WORD_PATTERN = re.compile(r"^[a-z]{5}$")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--allow-count-drift",
        action="store_true",
        help="write the list even when it no longer has the versioned count",
    )
    args = parser.parse_args()

    if not SOURCE.exists():
        print(
            "Missing generated source list. Run `python3 scripts/build_wordlists.py` first.",
            file=sys.stderr,
        )
        return 1

    words = sorted(
        {
            line.strip()
            for line in SOURCE.read_text(encoding="utf-8").splitlines()
            if WORD_PATTERN.fullmatch(line.strip())
        }
    )
    if len(words) != EXPECTED_COUNT and not args.allow_count_drift:
        print(
            f"Expected {EXPECTED_COUNT:,} words, found {len(words):,}. "
            "Review the new list and version its filename before publishing.",
            file=sys.stderr,
        )
        return 1

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text("\n".join(words) + "\n", encoding="utf-8")
    print(f"Wrote {len(words):,} words to {TARGET.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
