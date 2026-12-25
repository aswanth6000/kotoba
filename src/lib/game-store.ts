import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { GameSnapshot } from "@/lib/game";

export type PlayerStats = {
  played: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  distribution: number[];
  lastPlayedOn: string | null;
};

type Completion = { won: boolean; attempts: number };

type SyncedProgress = {
  puzzleDate: string;
  mode: "daily" | "archive";
  guesses: GameSnapshot["guesses"];
  status: GameSnapshot["status"];
};

type GameStore = {
  hydrated: boolean;
  sessionId: string | null;
  soundEnabled: boolean;
  enterToSubmit: boolean;
  stats: PlayerStats;
  completedDays: Record<string, Completion>;
  practiceGames: Record<string, GameSnapshot>;
  archiveGames: Record<string, GameSnapshot>;
  setHydrated: (value: boolean) => void;
  getSessionId: () => string;
  setSoundEnabled: (value: boolean) => void;
  setEnterToSubmit: (value: boolean) => void;
  savePracticeGame: (date: string, snapshot: GameSnapshot) => void;
  saveArchiveGame: (date: string, snapshot: GameSnapshot) => void;
  mergeSyncedProgress: (progress: SyncedProgress[]) => void;
  recordCompletion: (date: string, won: boolean, attempts: number) => void;
};

const emptyStats: PlayerStats = {
  played: 0,
  wins: 0,
  currentStreak: 0,
  bestStreak: 0,
  distribution: [0, 0, 0, 0, 0, 0],
  lastPlayedOn: null,
};

function previousUtcDay(date: string) {
  const value = new Date(date + "T00:00:00.000Z");
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

function statsFromCompletions(completedDays: Record<string, Completion>): PlayerStats {
  const dates = Object.keys(completedDays).sort();
  const distribution = [0, 0, 0, 0, 0, 0];
  let wins = 0;
  let currentStreak = 0;
  let bestStreak = 0;
  let previousDate: string | null = null;
  let previousWon = false;

  for (const date of dates) {
    const completion = completedDays[date];
    if (completion.won) {
      wins += 1;
      if (completion.attempts >= 1 && completion.attempts <= 6) {
        distribution[completion.attempts - 1] += 1;
      }
      currentStreak = previousWon && previousDate === previousUtcDay(date) ? currentStreak + 1 : 1;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else {
      currentStreak = 0;
    }
    previousDate = date;
    previousWon = completion.won;
  }

  return {
    played: dates.length,
    wins,
    currentStreak,
    bestStreak,
    distribution,
    lastPlayedOn: dates.at(-1) ?? null,
  };
}

function createSessionId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 3) | 8).toString(16);
  });
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      hydrated: false,
      sessionId: null,
      soundEnabled: true,
      enterToSubmit: false,
      stats: emptyStats,
      completedDays: {},
      practiceGames: {},
      archiveGames: {},
      setHydrated: (hydrated) => set({ hydrated }),
      getSessionId: () => {
        const { sessionId } = get();
        if (sessionId) return sessionId;
        const nextId = createSessionId();
        set({ sessionId: nextId });
        return nextId;
      },
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setEnterToSubmit: (enterToSubmit) => set({ enterToSubmit }),
      savePracticeGame: (date, snapshot) =>
        set((state) => ({ practiceGames: { ...state.practiceGames, [date]: snapshot } })),
      saveArchiveGame: (date, snapshot) =>
        set((state) => ({ archiveGames: { ...state.archiveGames, [date]: snapshot } })),
      mergeSyncedProgress: (progress) =>
        set((state) => {
          const completedDays = { ...state.completedDays };
          const archiveGames = { ...state.archiveGames };
          for (const item of progress) {
            const snapshot: GameSnapshot = {
              guesses: item.guesses,
              status: item.status,
              answer: null,
            };
            if (item.mode === "archive") {
              archiveGames[item.puzzleDate] = snapshot;
            } else if (item.status !== "in_progress") {
              completedDays[item.puzzleDate] = {
                won: item.status === "won",
                attempts: item.guesses.length,
              };
            }
          }
          return { completedDays, archiveGames, stats: statsFromCompletions(completedDays) };
        }),
      recordCompletion: (date, won, attempts) =>
        set((state) => {
          if (state.completedDays[date]) return state;
          const completedDays = { ...state.completedDays, [date]: { won, attempts } };
          return {
            completedDays,
            stats: statsFromCompletions(completedDays),
          };
        }),
    }),
    {
      name: "kotoba-player",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state) => ({
        sessionId: state.sessionId,
        soundEnabled: state.soundEnabled,
        enterToSubmit: state.enterToSubmit,
        stats: state.stats,
        completedDays: state.completedDays,
        practiceGames: state.practiceGames,
        archiveGames: state.archiveGames,
      }),
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
);
