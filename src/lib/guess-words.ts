const EXPECTED_WORD_COUNT = 14_478;

let pending: Promise<Set<string>> | null = null;

export function loadGuessWords(): Promise<Set<string>> {
  if (!pending) {
    pending = fetch("/kotoba-guesses-5-14478.txt", { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("guess list unavailable");
        return response.text();
      })
      .then((text) => {
        const entries = text.split(/\r?\n/);
        if (entries[entries.length - 1] === "") entries.pop();
        if (entries.length !== EXPECTED_WORD_COUNT || entries.some((word) => !/^[a-z]{5}$/.test(word))) {
          throw new Error("guess list format mismatch");
        }
        const words = new Set(entries);
        if (words.size !== EXPECTED_WORD_COUNT) {
          throw new Error("guess list version mismatch");
        }
        return words;
      })
      .catch((error: unknown) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}
