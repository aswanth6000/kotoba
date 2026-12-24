import { getSupabaseClient } from "@/lib/supabase/client";
import type { GameSnapshot } from "@/lib/game";

type DailyResponse = GameSnapshot & {
  puzzleDate: string;
  nextResetAt: string;
  exhausted?: boolean;
};

type GuessResponse = GameSnapshot & {
  accepted: boolean;
  code?: "invalid-length" | "invalid-word" | "game-ended";
};

export type ArchiveProgress = {
  puzzleDate: string;
  status: "in_progress" | "won" | "lost";
  guesses: GameSnapshot["guesses"];
  mode: "daily" | "archive";
};

async function invoke<T>(body: Record<string, string>) {
  const client = getSupabaseClient();
  if (!client) throw new Error("Supabase is not configured.");
  const { data, error } = await client.functions.invoke("daily-wordle", { body });
  if (error) throw new Error("The daily word service is unavailable.");
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export function getDailyGame(sessionId: string) {
  return getGame(sessionId, "daily");
}

export function getGame(sessionId: string, mode: "daily" | "archive", puzzleDate?: string) {
  return invoke<DailyResponse>({ action: "game", sessionId, mode, ...(puzzleDate ? { puzzleDate } : {}) });
}

export function sendGuess(sessionId: string, guess: string, mode: "daily" | "archive", puzzleDate: string) {
  return invoke<GuessResponse>({ action: "guess", sessionId, guess, mode, puzzleDate });
}

export function getArchiveDays(sessionId: string, page: number) {
  return invoke<{ dates: string[]; page: number; hasMore: boolean }>({
    action: "archive",
    sessionId,
    page: String(page),
  });
}

export function syncProgress(sessionId: string) {
  return invoke<{ progress: ArchiveProgress[] }>({ action: "sync", sessionId });
}
