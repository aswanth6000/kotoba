# Word lists for Kotoba

The downloadable source snapshots are in [`source/`](source/). Clean, lowercase
ASCII words are deduplicated, sorted, and split into one file per word length in
[`by-length/`](by-length/). See [`manifest.json`](manifest.json) for the exact
word counts and SHA-256 hashes.

The game ships [`/public/kotoba-guesses-5-14478.txt`](../../public/kotoba-guesses-5-14478.txt)
as its five-letter validation list. Rebuild it from the current snapshots with:

```sh
python3 scripts/build_wordlists.py
python3 scripts/emit_client_wordlist.py
```

The emitter checks that the deduplicated list still has 14,478 words. If that
count changes, review the list and update its versioned filename before release.

## Use the lists

- `by-length/wordnik_enable_union/5.txt` is the broad five-letter validation
  dictionary built from the Wordnik and ENABLE lists.
- `by-length/all_sources_union/` is the deduplicated union of every collected
  source, grouped by word length. The original answer array remains separately
  preserved in `source/wordle-reference/wordles.json`.
- `by-length/enable/5.txt` contains the ENABLE five-letter words; the supplied
  ENABLE data is grouped for all its available lengths.
- `by-length/puzzlecottage_wordle/5.txt` is Puzzle Cottage's explicitly labeled
  allowed-guess pool.
- `by-length/kaggle_english_dictionary/` contains the unique English headwords
  from the Kaggle dictionary. Its source CSV keeps the associated part of speech
  and definitions.
- `by-length/wordle_answers/5.txt` and
  `by-length/wordle_nonanswers/5.txt` preserve the distinction in the
  Wordle-reference repository. `by-length/wordle_all_valid_guesses/5.txt`
  combines the two sets.

The Wordnik/ENABLE union is useful as a starting guess dictionary, but broad
corpora contain obscure, archaic, and technical terms. Review and curate a
separate answer pool for a player-facing daily puzzle.

The Kaggle headwords are stored separately because Kaggle reports the dataset's
license as `Unknown`. The shipped five-letter list includes words from the full
source union; see [`SOURCES.md`](SOURCES.md) and
[`/public/kotoba-wordlist-sources.txt`](../../public/kotoba-wordlist-sources.txt)
for source notes.

To rebuild from the stored snapshots, run:

```sh
python3 scripts/build_wordlists.py
```

Use `--refresh` to download newer copies from the listed URLs before rebuilding.
The refresh can change list membership and counts as upstream data changes. The
Kaggle CSV is fetched from the public Kaggle dataset endpoint; `kagglehub` is not
required to rebuild the grouped files.

## Licensing and provenance

See [`SOURCES.md`](SOURCES.md) for source links, licensing notes, and suitability
details. The runtime list also has a public source and license notice.
