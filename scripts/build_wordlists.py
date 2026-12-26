#!/usr/bin/env python3
"""Download and group word-list snapshots for the Kotoba word game."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import shutil
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "wordlists"
SOURCE = DATA / "source"
GROUPED = DATA / "by-length"
WORD_PATTERN = re.compile(r"^[a-z]+$")

URLS = {
    "wordnik": "https://raw.githubusercontent.com/wordnik/wordlist/main/wordlist-20210729.txt",
    "enable": "https://puzzlecottage.com/data/enable-word-list.json",
    "puzzlecottage_wordle": "https://puzzlecottage.com/data/wordle-valid-words.txt",
    "wordle_answers": "https://raw.githubusercontent.com/stuartpb/wordles/main/wordles.json",
    "wordle_nonanswers": "https://raw.githubusercontent.com/stuartpb/wordles/main/nonwordles.json",
    "wordnik_license": "https://raw.githubusercontent.com/wordnik/wordlist/main/LICENSE",
}
KAGGLE_DATASET_REF = "kaleidawave/english-dictionary"
KAGGLE_VIEW_URL = (
    "https://www.kaggle.com/api/v1/datasets/view/" + KAGGLE_DATASET_REF
)
KAGGLE_LIST_URL = "https://www.kaggle.com/api/v1/datasets/list/" + KAGGLE_DATASET_REF
KAGGLE_DOWNLOAD_URL = (
    "https://www.kaggle.com/api/v1/datasets/download/"
    + KAGGLE_DATASET_REF
    + "/dictionary.csv"
)


def download(url: str, target: Path, refresh: bool) -> None:
    if target.exists() and not refresh:
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(
        url, headers={"User-Agent": "kotoba-wordlist-builder/1.0"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        target.write_bytes(response.read())


def download_kaggle_dictionary(csv_path: Path, metadata_path: Path, refresh: bool) -> dict:
    """Fetch the current public Kaggle CSV and record dataset/file metadata."""
    if csv_path.exists() and metadata_path.exists() and not refresh:
        return json.loads(metadata_path.read_text(encoding="utf-8"))

    def get_json(url: str) -> dict:
        request = urllib.request.Request(
            url, headers={"User-Agent": "kotoba-wordlist-builder/1.0"}
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read().decode("utf-8"))

    dataset = get_json(KAGGLE_VIEW_URL)
    listing = get_json(KAGGLE_LIST_URL)
    file_record = next(
        item
        for item in listing.get("datasetFiles", [])
        if item.get("name") == "dictionary.csv"
    )
    version = dataset.get("currentVersionNumber")
    if not version:
        raise RuntimeError("Kaggle did not return a current dataset version")

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    if not csv_path.exists() or refresh:
        url = f"{KAGGLE_DOWNLOAD_URL}?datasetVersionNumber={version}"
        request = urllib.request.Request(
            url, headers={"User-Agent": "kotoba-wordlist-builder/1.0"}
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            archive_bytes = response.read()
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
            member = next(
                (name for name in archive.namelist() if name.endswith("dictionary.csv")),
                None,
            )
            if member is None:
                raise RuntimeError("Kaggle download did not contain dictionary.csv")
            csv_path.write_bytes(archive.read(member))

    metadata = {
        "dataset_ref": KAGGLE_DATASET_REF,
        "dataset_url": f"https://www.kaggle.com/datasets/{KAGGLE_DATASET_REF}",
        "metadata_api_url": KAGGLE_VIEW_URL,
        "title": dataset.get("title"),
        "subtitle": dataset.get("subtitle"),
        "description": dataset.get("description"),
        "license": dataset.get("licenseName"),
        "current_version": version,
        "last_updated": dataset.get("lastUpdated"),
        "dataset_total_bytes": dataset.get("totalBytes"),
        "file_name": file_record.get("name"),
        "file_bytes": file_record.get("totalBytes"),
        "download_url": f"{KAGGLE_DOWNLOAD_URL}?datasetVersionNumber={version}",
    }
    metadata_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path.write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return metadata


def normalized(words: list[str]) -> tuple[list[str], int]:
    clean: set[str] = set()
    rejected = 0
    for raw in words:
        word = str(raw).strip().lower()
        if WORD_PATTERN.fullmatch(word):
            clean.add(word)
        else:
            rejected += 1
    return sorted(clean), rejected


def read_wordnik(path: Path) -> list[str]:
    words = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if len(line) >= 2 and line[0] == line[-1] == '"':
            line = line[1:-1]
        words.append(line)
    return words


def read_enable(path: Path) -> list[str]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    # Puzzle Cottage renamed this field to `mawords`; accept both snapshots.
    by_length = payload.get("words", payload.get("mawords"))
    if by_length is None:
        raise RuntimeError("ENABLE JSON has no words or mawords field")
    if isinstance(by_length, dict):
        return [word for bucket in by_length.values() for word in bucket]
    return list(by_length)


def read_json_words(path: Path) -> list[str]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload if isinstance(payload, list) else payload["words"]


def read_plain_words(path: Path) -> list[str]:
    return [
        line.strip()
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]


def read_kaggle_dictionary(path: Path) -> list[str]:
    with path.open("r", encoding="utf-8-sig", newline="") as source_file:
        reader = csv.DictReader(source_file)
        if not reader.fieldnames or "Word" not in reader.fieldnames:
            raise RuntimeError("Kaggle dictionary.csv has no Word column")
        return [row.get("Word", "") for row in reader]


def group_words(words: list[str], name: str) -> dict[str, int]:
    buckets: dict[int, list[str]] = defaultdict(list)
    for word in words:
        buckets[len(word)].append(word)
    counts: dict[str, int] = {}
    for length, bucket in sorted(buckets.items()):
        target = GROUPED / name / f"{length}.txt"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("\n".join(bucket) + "\n", encoding="utf-8")
        counts[str(length)] = len(bucket)
    return counts


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source_file:
        for chunk in iter(lambda: source_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--refresh", action="store_true", help="redownload the source snapshots"
    )
    args = parser.parse_args()

    source_paths = {
        "wordnik": SOURCE / "wordnik" / "wordlist-20210729.txt",
        "enable": SOURCE / "enable" / "enable-word-list.json",
        "puzzlecottage_wordle": SOURCE / "puzzlecottage" / "wordle-valid-words.txt",
        "wordle_answers": SOURCE / "wordle-reference" / "wordles.json",
        "wordle_nonanswers": SOURCE / "wordle-reference" / "nonwordles.json",
        "wordnik_license": SOURCE / "wordnik" / "LICENSE",
    }
    for key, path in source_paths.items():
        download(URLS[key], path, args.refresh)
    kaggle_path = SOURCE / "kaggle" / "dictionary.csv"
    kaggle_metadata_path = SOURCE / "kaggle" / "dataset-metadata.json"
    kaggle_metadata = download_kaggle_dictionary(
        kaggle_path, kaggle_metadata_path, args.refresh
    )

    source_words = {
        "wordnik": read_wordnik(source_paths["wordnik"]),
        "enable": read_enable(source_paths["enable"]),
        "puzzlecottage_wordle": read_plain_words(source_paths["puzzlecottage_wordle"]),
        "wordle_answers": read_json_words(source_paths["wordle_answers"]),
        "wordle_nonanswers": read_json_words(source_paths["wordle_nonanswers"]),
        "kaggle_english_dictionary": read_kaggle_dictionary(kaggle_path),
    }

    if GROUPED.exists():
        shutil.rmtree(GROUPED)
    grouped_counts = {}
    clean_sources = {}
    rejected_counts = {}
    for key, values in source_words.items():
        clean_sources[key], rejected_counts[key] = normalized(values)
        grouped_counts[key] = group_words(clean_sources[key], key)

    wordle_valid = sorted(
        set(clean_sources["wordle_answers"])
        | set(clean_sources["wordle_nonanswers"])
    )
    grouped_counts["wordle_all_valid_guesses"] = group_words(
        wordle_valid, "wordle_all_valid_guesses"
    )

    open_lexicon = sorted(
        set(clean_sources["wordnik"]) | set(clean_sources["enable"])
    )
    grouped_counts["wordnik_enable_union"] = group_words(
        open_lexicon, "wordnik_enable_union"
    )

    all_source_words = sorted(
        set().union(*(set(words) for words in clean_sources.values()))
    )
    grouped_counts["all_sources_union"] = group_words(
        all_source_words, "all_sources_union"
    )

    snapshots = {}
    for key, path in source_paths.items():
        snapshots[key] = {
            "path": path.relative_to(ROOT).as_posix(),
            "url": URLS[key],
            "sha256": sha256(path),
            "bytes": path.stat().st_size,
        }
    snapshots["kaggle_english_dictionary"] = {
        "path": kaggle_path.relative_to(ROOT).as_posix(),
        "metadata_path": kaggle_metadata_path.relative_to(ROOT).as_posix(),
        "metadata_sha256": sha256(kaggle_metadata_path),
        "url": kaggle_metadata["download_url"],
        "dataset_ref": kaggle_metadata["dataset_ref"],
        "current_version": kaggle_metadata["current_version"],
        "license": kaggle_metadata["license"],
        "sha256": sha256(kaggle_path),
        "bytes": kaggle_path.stat().st_size,
    }

    manifest = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "normalization": "lowercase ASCII words only ([a-z]+), deduplicated and sorted; length is character count",
        "sources": snapshots,
        "datasets": {
            key: {
                "unique_word_count": len(clean_sources[key]),
                "rejected_entry_count": rejected_counts[key],
                "counts_by_length": grouped_counts[key],
            }
            for key in source_words
        },
        "derived": {
            "wordle_all_valid_guesses": {
                "unique_word_count": len(wordle_valid),
                "counts_by_length": grouped_counts["wordle_all_valid_guesses"],
            },
            "wordnik_enable_union": {
                "unique_word_count": len(open_lexicon),
                "counts_by_length": grouped_counts["wordnik_enable_union"],
            },
            "all_sources_union": {
                "unique_word_count": len(all_source_words),
                "counts_by_length": grouped_counts["all_sources_union"],
            },
        },
    }
    (DATA / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
