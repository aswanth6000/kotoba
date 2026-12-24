# Source notes

The snapshots and generated groups in this directory were collected on
2026-12-24. See [`manifest.json`](manifest.json) for exact file hashes, byte
sizes, normalization details, and counts.

| Source | What it provides | License / usage notes |
| --- | --- | --- |
| [Wordnik Wordlist](https://github.com/wordnik/wordlist) | Game-oriented English word list; MIT-licensed repository. | The repository describes this as a list for game developers. The MIT license is saved beside the snapshot at `source/wordnik/LICENSE`; retain its notice when redistributing. The repository also offers a richer licensed game dataset through the [Wordnik developer site](https://developer.wordnik.com/). |
| [ENABLE data from Puzzle Cottage](https://puzzlecottage.com/data/) | About 80,000 ENABLE words from lengths 2–8. | The provider labels the data public domain and includes that claim in the JSON snapshot. This is a repackaging of ENABLE; retain the source attribution and review the provider's current terms before redistribution. |
| [Puzzle Cottage Wordle-compatible words](https://puzzlecottage.com/data/wordle-valid-words.txt) | 8,636 ENABLE five-letter allowed guesses. | The provider labels this list public domain and clearly distinguishes it from the smaller NYT answer list. This is bundled as its own source-specific group. |
| [Kaggle English Dictionary](https://www.kaggle.com/datasets/kaleidawave/english-dictionary) | Version 2 contains `dictionary.csv` with `Word`, `POS`, and `Definition` columns; the grouped files use unique normalized values from `Word`. | Kaggle reports the license as `Unknown`. The dataset description says it is a modified fork of [English-Odia word pairs](https://www.kaggle.com/datasets/soumendrak/dictionary-english-odia-word-pairs). The CSV and metadata are retained separately; do not redistribute or merge into a shipped game dictionary until its license is confirmed. |
| [Stuart P. Bentley's `wordles` repository](https://github.com/stuartpb/wordles) | Separate NYT Wordle solution and accepted non-answer lists. | The repository has no SPDX license. Its README says common word lists are commonly considered public domain, but also says the lists were taken from NYT's page JavaScript. The snapshots here are retained as a clearly separated reference because they were explicitly requested; they are not merged into the open lexicon and this repository does not assign them a license. Get legal review before redistributing or using its answer sequence in a public game. |

## Additional options reviewed

- [English Speller Database (ESDB, formerly SCOWL v2)](https://wordlist.aspell.net/)
  supports dialect, frequency, variant, and part-of-speech filtering, so it is a
  stronger option when you need US/UK/Canadian/Australian spelling control. Its
  format and licensing are more involved than a single plain word list; inspect
  the current [project repository](https://github.com/en-wl/wordlist) and the
  chosen export's notices before bundling it.
- [dwyl/english-words](https://github.com/dwyl/english-words) advertises a very
  large alphabetic corpus. Its README says copyright still belongs to the
  upstream Infochimps source, while the repository also includes an Unlicense
  file. Because those provenance statements conflict, it was not copied into
  this dataset.
- The [Wordnik API](https://developer.wordnik.com/) can provide definitions,
  examples, and related-word data after a player solves a word. It is an API
  product, not a ready-to-vendor bulk word list; check its current key and game
  licensing requirements.

The bundled sources give you a broad accepted-guess lexicon and a separate
five-letter candidate pool. For a Wordle-like game, keep answer selection under
your control instead of shipping NYT's ordered daily solution sequence.
