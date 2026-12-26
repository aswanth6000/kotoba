"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import {
  ArrowRight,
  BarChart3,
  Check,
  CircleHelp,
  CornerDownLeft,
  Copy,
  Delete,
  History,
  Download,
  LoaderCircle,
  Keyboard,
  KeyboardOff,
  Share2,
  Settings2,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AccountDialog } from "@/components/game/account-dialog";
import { ArchiveDialog } from "@/components/game/archive-dialog";
import { ThemeToggle } from "@/components/game/theme-toggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { useGameStore } from "@/lib/game-store";
import { keyboardMarks, scoreGuess, type GameSnapshot, type GameStatus, type GuessRow, type TileMark } from "@/lib/game";
import { copyShareResultText, createShareResultCard, createShareResultText, type ShareResultInput } from "@/lib/share-result";
import { loadGuessWords } from "@/lib/guess-words";
import { getGame, sendGuess, syncProgress } from "@/lib/supabase/game-api";
import { getSupabaseClient, supabaseConfigured } from "@/lib/supabase/client";
import { playKey, playReveal, playSubmit, playWin } from "@/lib/sound";

type DialogMode = "help" | "stats" | "result" | "settings" | null;
type StatsFilter = "all-time" | "daily" | "archive";
type NotebookEntry = {
  date: string;
  mode: "daily" | "archive";
  status: GameStatus;
  attempts: number;
};
type ShareCardState =
  | { key: string; status: "ready"; file: File; previewUrl: string }
  | { key: string; status: "error"; message: string };

const PREVIEW_ANSWER = "CLOVE";
const MAX_GUESSES = 6;
const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const keyboardKeyBaseClasses = "kotoba-key grid h-[45px] min-w-0 flex-1 place-items-center rounded-lg border border-transparent font-[650] text-foreground transition-[background-color,transform,border-color] duration-[120ms] cursor-pointer [-webkit-tap-highlight-color:transparent] active:translate-y-px active:scale-[.97] disabled:cursor-default focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 motion-reduce:transition-none max-[850px]:h-[42px] max-[700px]:h-[clamp(40px,11.3vw,47px)] max-[700px]:rounded-[4px] max-[370px]:h-[39px]";
const keyboardActionClasses = "min-w-[59px] flex-[1.6] bg-[var(--keyboard-action)] text-[9px] tracking-[.05em] max-[850px]:min-w-[48px] max-[700px]:min-w-0 max-[700px]:flex-[1.65] max-[700px]:text-[8px] max-[370px]:text-[11px]";
const keyboardLetterClasses = "bg-[var(--keyboard-key)] text-[13px] font-[650] hover:border-[var(--keyboard-key-hover-border)] hover:bg-[var(--keyboard-key-hover)] max-[700px]:text-xs max-[370px]:text-[11px]";

function utcDate() {
  return new Date().toISOString().slice(0, 10);
}

function nextMidnight(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString();
}

function dateLabel(date: string) {
  if (!date) return "Today's puzzle";
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00.000Z"));
}

function archiveDateLabel(date: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00.000Z"));
}

function notebookResultLabel(entry: NotebookEntry) {
  if (entry.status === "won") {
    return "Solved in " + entry.attempts + (entry.attempts === 1 ? " guess" : " guesses");
  }
  if (entry.status === "lost") return "Not solved · " + entry.attempts + " guesses";
  return entry.attempts + (entry.attempts === 1 ? " guess" : " guesses") + " · in progress";
}

function countdownLabel(milliseconds: number) {
  if (milliseconds <= 0) return "00:00:00";
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, "0")).join(":");
}

function isStatsFilter(value: string): value is StatsFilter {
  return value === "all-time" || value === "daily" || value === "archive";
}

function normalizeSnapshot(snapshot: GameSnapshot) {
  return {
    guesses: snapshot.guesses,
    status: snapshot.status,
    answer: snapshot.answer ?? null,
  };
}

function FeedbackKey({ mark, letter, description }: { mark: TileMark; letter: string; description: string }) {
  return (
    <div className="kotoba-feedback-key flex items-center gap-3">
      <span aria-hidden="true" className={cn("grid size-6 flex-none place-items-center rounded-[4px] text-[11px] font-bold text-foreground", tileMarkClass(mark))}>{letter}</span>
      <span className="text-[10px] text-muted-foreground">{description}</span>
    </div>
  );
}

function tileMarkClass(mark: TileMark) {
  switch (mark) {
    case "correct": return "border border-transparent bg-[var(--tile-correct)]";
    case "present": return "border border-transparent bg-[var(--tile-present)]";
    case "absent": return "border border-transparent bg-[var(--tile-absent)]";
  }
}

export function GameClient() {
  const prefersReducedMotion = useReducedMotion();
  const { resolvedTheme } = useTheme();
  const hydrated = useGameStore((state) => state.hydrated);
  const getSessionId = useGameStore((state) => state.getSessionId);
  const storedSessionId = useGameStore((state) => state.sessionId);
  const soundEnabled = useGameStore((state) => state.soundEnabled);
  const setSoundEnabled = useGameStore((state) => state.setSoundEnabled);
  const enterToSubmit = useGameStore((state) => state.enterToSubmit);
  const setEnterToSubmit = useGameStore((state) => state.setEnterToSubmit);
  const practiceGames = useGameStore((state) => state.practiceGames);
  const archiveGames = useGameStore((state) => state.archiveGames);
  const completedDays = useGameStore((state) => state.completedDays);
  const savePracticeGame = useGameStore((state) => state.savePracticeGame);
  const saveArchiveGame = useGameStore((state) => state.saveArchiveGame);
  const mergeSyncedProgress = useGameStore((state) => state.mergeSyncedProgress);
  const recordCompletion = useGameStore((state) => state.recordCompletion);
  const stats = useGameStore((state) => state.stats);
  const [statsFilter, setStatsFilter] = useState<StatsFilter>("all-time");
  const dailyHistory = useMemo(
    () => Object.entries(completedDays)
      .map(([date, completion]) => ({
        date,
        mode: "daily" as const,
        status: completion.won ? "won" as const : "lost" as const,
        attempts: completion.attempts,
      }))
      .sort((first, second) => second.date.localeCompare(first.date)),
    [completedDays],
  );
  const archiveHistory = useMemo(
    () => Object.entries(archiveGames)
      .filter(([, snapshot]) => snapshot.guesses.length > 0)
      .map(([date, snapshot]) => ({
        date,
        mode: "archive" as const,
        status: snapshot.status,
        attempts: snapshot.guesses.length,
      }))
      .sort((first, second) => second.date.localeCompare(first.date)),
    [archiveGames],
  );
  const allTimeHistory = useMemo(
    () => [...dailyHistory, ...archiveHistory]
      .sort((first, second) => second.date.localeCompare(first.date) || (first.mode === "daily" ? -1 : 1)),
    [archiveHistory, dailyHistory],
  );
  const archiveStats = useMemo(() => {
    const completed = archiveHistory.filter((entry) => entry.status !== "in_progress");
    const distribution = Array(6).fill(0) as number[];
    let wins = 0;
    for (const entry of completed) {
      if (entry.status !== "won") continue;
      wins += 1;
      if (entry.attempts >= 1 && entry.attempts <= 6) distribution[entry.attempts - 1] += 1;
    }
    return { played: completed.length, wins, distribution };
  }, [archiveHistory]);
  const allTimeDistribution = stats.distribution.map((count, index) => count + archiveStats.distribution[index]);
  const allTimePlayed = stats.played + archiveStats.played;
  const allTimeWins = stats.wins + archiveStats.wins;
  const notebookPlayed = statsFilter === "daily"
    ? stats.played
    : statsFilter === "archive"
      ? archiveStats.played
      : allTimePlayed;
  const notebookWins = statsFilter === "daily"
    ? stats.wins
    : statsFilter === "archive"
      ? archiveStats.wins
      : allTimeWins;
  const notebookDistribution = statsFilter === "daily"
    ? stats.distribution
    : statsFilter === "archive"
      ? archiveStats.distribution
      : allTimeDistribution;
  const notebookWinRate = notebookPlayed ? Math.round((notebookWins / notebookPlayed) * 100) : 0;
  const notebookHistory = statsFilter === "daily"
    ? dailyHistory
    : statsFilter === "archive"
      ? archiveHistory
      : allTimeHistory;

  const [puzzleDate, setPuzzleDate] = useState("");
  const [puzzleMode, setPuzzleMode] = useState<"daily" | "archive">("daily");
  const [nextResetAt, setNextResetAt] = useState<string | null>(null);
  const [guesses, setGuesses] = useState<GuessRow[]>([]);
  const [status, setStatus] = useState<GameStatus>("in_progress");
  const [answer, setAnswer] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [revealingRowIndex, setRevealingRowIndex] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExhausted, setIsExhausted] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveSessionId, setArchiveSessionId] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [dialog, setDialog] = useState<DialogMode>(null);
  const [shareCardState, setShareCardState] = useState<ShareCardState | null>(null);
  const [now, setNow] = useState(0);
  const [shake, setShake] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const resettingRef = useRef(false);
  const puzzleRequestRef = useRef(0);
  const submissionInFlightRef = useRef(false);
  const guessWordsRef = useRef<Set<string> | null>(null);
  const shakeTimeoutRef = useRef<number | null>(null);
  const shakeFrameRef = useRef<number | null>(null);
  const syncedUserRef = useRef<string | null>(null);
  const shareCardUrlRef = useRef<string | null>(null);
  const gameOver = status !== "in_progress" || isExhausted;
  const keyboard = useMemo(() => keyboardMarks(guesses), [guesses]);
  const shareCardKey = dialog === "result" && status !== "in_progress" && puzzleDate && guesses.length > 0
    ? [puzzleMode, puzzleDate, status, resolvedTheme, guesses.map(({ marks }) => marks.join("")).join("/")].join(":")
    : null;
  const currentShareCardState = shareCardKey && shareCardState?.key === shareCardKey ? shareCardState : null;
  const shareCard = currentShareCardState?.status === "ready" ? currentShareCardState : null;
  const shareCardLoading = shareCardKey !== null && currentShareCardState === null;
  const shareCardError = currentShareCardState?.status === "error" ? currentShareCardState.message : null;

  const triggerShake = useCallback(() => {
    if (shakeFrameRef.current !== null) window.cancelAnimationFrame(shakeFrameRef.current);
    if (shakeTimeoutRef.current !== null) window.clearTimeout(shakeTimeoutRef.current);
    setShake(false);
    shakeFrameRef.current = window.requestAnimationFrame(() => {
      shakeFrameRef.current = null;
      setShake(true);
      shakeTimeoutRef.current = window.setTimeout(() => {
        setShake(false);
        shakeTimeoutRef.current = null;
      }, 520);
    });
  }, []);

  const openArchive = useCallback(() => {
    setArchiveSessionId(getSessionId());
    setArchiveOpen(true);
  }, [getSessionId]);

  const applySnapshot = useCallback((
    snapshot: GameSnapshot,
    date: string,
    showResult: boolean,
    mode: "daily" | "archive" = "daily",
    nextReset?: string,
    exhausted = false,
  ) => {
    const clean = normalizeSnapshot(snapshot);
    setPuzzleMode(mode);
    setPuzzleDate(date);
    setIsExhausted(exhausted);
    setGuesses(clean.guesses);
    setStatus(clean.status);
    setAnswer(clean.answer);
    setInput("");
    setNextResetAt(nextReset ?? nextMidnight(date));
    if (clean.status !== "in_progress") {
      if (mode === "daily") recordCompletion(date, clean.status === "won", clean.guesses.length);
      else saveArchiveGame(date, clean);
      if (showResult) setDialog("result");
    }
    if (mode === "archive") saveArchiveGame(date, clean);
  }, [recordCompletion, saveArchiveGame]);

  const refreshPuzzle = useCallback(async (mode: "daily" | "archive" = "daily", requestedDate?: string) => {
    const requestId = ++puzzleRequestRef.current;
    const sessionId = getSessionId();
    setLoadError(null);
    setRevealingRowIndex(null);
    setLoading(true);
    try {
      const daily = await getGame(sessionId, mode, requestedDate);
      if (requestId !== puzzleRequestRef.current) return;
      setLoadError(null);
      const snapshot: GameSnapshot = {
        guesses: daily.guesses ?? [],
        status: daily.status ?? "in_progress",
        answer: daily.answer ?? null,
      };
      applySnapshot(snapshot, daily.puzzleDate, false, mode, daily.nextResetAt, daily.exhausted ?? false);
    } catch (error) {
      if (requestId === puzzleRequestRef.current) {
        setLoadError(error instanceof Error ? error.message : "The daily puzzle could not be loaded.");
      }
    } finally {
      if (requestId === puzzleRequestRef.current) setLoading(false);
    }
  }, [applySnapshot, getSessionId]);

  useEffect(() => {
    void useGameStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    void loadGuessWords()
      .then((words) => {
        if (active) guessWordsRef.current = words;
      })
      .catch(() => {
        // The server still validates guesses when the local list is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => () => {
    if (shakeFrameRef.current !== null) window.cancelAnimationFrame(shakeFrameRef.current);
    if (shakeTimeoutRef.current !== null) window.clearTimeout(shakeTimeoutRef.current);
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let active = true;

    const handleUser = (nextUser: User | null) => {
      if (!active) return;
      setUser(nextUser);
      if (!nextUser) {
        syncedUserRef.current = null;
        return;
      }
      if (syncedUserRef.current === nextUser.id) return;
      syncedUserRef.current = nextUser.id;
      const sessionId = getSessionId();
      window.setTimeout(() => {
        void syncProgress(sessionId)
          .then(({ progress }) => {
            if (!active) return;
            mergeSyncedProgress(progress);
            void refreshPuzzle("daily");
          })
          .catch(() => toast("Signed in, but progress sync could not finish. Try reloading."));
      }, 0);
    };

    void client.auth.getSession().then(({ data }) => handleUser(data.session?.user ?? null));
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      handleUser(session?.user ?? null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [getSessionId, mergeSyncedProgress, refreshPuzzle]);

  useEffect(() => {
    if (!hydrated) return;
    const request = window.setTimeout(() => {
      if (supabaseConfigured) {
        void refreshPuzzle();
        return;
      }
      const date = utcDate();
      const preview = practiceGames[date] ?? { guesses: [], status: "in_progress" as const, answer: null };
      applySnapshot(preview, date, false);
      setLoading(false);
    }, 0);
    return () => window.clearTimeout(request);
  }, [applySnapshot, hydrated, practiceGames, refreshPuzzle]);

  useEffect(() => {
    const firstFrame = window.requestAnimationFrame(() => setNow(Date.now()));
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.clearInterval(timer);
    };
  }, []);

  const remaining = nextResetAt ? Math.max(0, Date.parse(nextResetAt) - now) : 0;
  const resetReached = Boolean(nextResetAt && remaining <= 0);

  useEffect(() => {
    if (!hydrated || !resetReached || resettingRef.current) return;
    resettingRef.current = true;
    const reset = async () => {
      try {
        if (supabaseConfigured) {
          await refreshPuzzle();
        } else {
          const date = utcDate();
          const preview = practiceGames[date] ?? { guesses: [], status: "in_progress" as const, answer: null };
          applySnapshot(preview, date, false);
        }
      } finally {
        resettingRef.current = false;
      }
    };
    void reset();
  }, [applySnapshot, hydrated, practiceGames, refreshPuzzle, resetReached]);

  const completeGame = useCallback((snapshot: GameSnapshot, date: string, mode: "daily" | "archive") => {
    const clean = normalizeSnapshot(snapshot);
    if (mode === "daily") recordCompletion(date, clean.status === "won", clean.guesses.length);
    else saveArchiveGame(date, clean);
    if (clean.status === "won") playWin(soundEnabled);
    setDialog("result");
  }, [recordCompletion, saveArchiveGame, soundEnabled]);

  const submitGuess = useCallback(async () => {
    if (loading || submitting || submissionInFlightRef.current || gameOver) return;
    if (input.length !== 5) {
      triggerShake();
      toast("A guess needs five letters.");
      return;
    }

    const guess = input.toLowerCase();
    const words = guessWordsRef.current;
    if (supabaseConfigured && words && !words.has(guess)) {
      triggerShake();
      toast("Not in word list");
      return;
    }

    playSubmit(soundEnabled);
    submissionInFlightRef.current = true;
    setSubmitting(true);
    setLoadError(null);

    if (!supabaseConfigured) {
      try {
        const row: GuessRow = { word: guess, marks: scoreGuess(guess, PREVIEW_ANSWER.toLowerCase()) };
        const nextGuesses = [...guesses, row];
        const nextStatus: GameStatus = guess === PREVIEW_ANSWER.toLowerCase()
          ? "won"
          : nextGuesses.length === MAX_GUESSES
            ? "lost"
            : "in_progress";
        const snapshot: GameSnapshot = {
          guesses: nextGuesses,
          status: nextStatus,
          answer: nextStatus === "in_progress" ? null : PREVIEW_ANSWER.toLowerCase(),
        };
        setRevealingRowIndex(nextGuesses.length - 1);
        setGuesses(nextGuesses);
        setStatus(nextStatus);
        setAnswer(snapshot.answer ?? null);
        setInput("");
        savePracticeGame(puzzleDate, snapshot);
        setAnnouncement(
          "Guess " + nextGuesses.length + ": " + row.word.toUpperCase() + ". " + row.marks.join(", ") + ".",
        );
        playReveal(soundEnabled, row.marks);
        if (nextStatus !== "in_progress") completeGame(snapshot, puzzleDate, puzzleMode);
      } finally {
        submissionInFlightRef.current = false;
        setSubmitting(false);
      }
      return;
    }

    const requestId = puzzleRequestRef.current;
    const previousGuesses = guesses;
    setGuesses([...previousGuesses, { word: guess, marks: [], pending: true }]);
    setRevealingRowIndex(previousGuesses.length);
    setInput("");

    try {
      const response = await sendGuess(getSessionId(), guess, puzzleMode, puzzleDate);
      if (requestId !== puzzleRequestRef.current) return;
      if (!response.accepted) {
        setGuesses(previousGuesses);
        setRevealingRowIndex(null);
        setInput(guess);
        if (response.code === "invalid-word") {
          triggerShake();
          toast("Not in word list");
        } else if (response.code === "invalid-length") {
          triggerShake();
          toast("A guess needs five letters.");
        } else {
          const daily = await getGame(getSessionId(), puzzleMode, puzzleDate);
          if (requestId !== puzzleRequestRef.current) return;
          applySnapshot(daily, daily.puzzleDate, false, puzzleMode, daily.nextResetAt, daily.exhausted ?? false);
          if (daily.status !== "in_progress") toast("This puzzle is already complete.");
        }
        return;
      }

      const snapshot: GameSnapshot = {
        guesses: response.guesses ?? [],
        status: response.status ?? "in_progress",
        answer: response.answer ?? null,
      };
      const newRow = snapshot.guesses[snapshot.guesses.length - 1];
      if (!newRow || snapshot.guesses.length !== previousGuesses.length + 1) {
        throw new Error("The game service returned an incomplete guess.");
      }
      setRevealingRowIndex(snapshot.guesses.length - 1);
      setGuesses(snapshot.guesses);
      setStatus(snapshot.status);
      setAnswer(snapshot.answer ?? null);
      setInput("");
      if (puzzleMode === "archive") saveArchiveGame(puzzleDate, snapshot);
      setAnnouncement(
        "Guess " + snapshot.guesses.length + ": " + newRow.word.toUpperCase() + ". " + newRow.marks.join(", ") + ".",
      );
      playReveal(soundEnabled, newRow.marks);
      if (snapshot.status !== "in_progress") completeGame(snapshot, puzzleDate, puzzleMode);
    } catch {
      if (requestId !== puzzleRequestRef.current) return;

      let latestGame: Awaited<ReturnType<typeof getGame>> | null = null;
      try {
        latestGame = await getGame(getSessionId(), puzzleMode, puzzleDate);
      } catch {
        // The service may be offline; keep the draft available for a retry.
      }

      if (requestId !== puzzleRequestRef.current) return;
      if (latestGame && latestGame.guesses.length > previousGuesses.length) {
        const snapshot: GameSnapshot = {
          guesses: latestGame.guesses,
          status: latestGame.status,
          answer: latestGame.answer ?? null,
        };
        const newRow = snapshot.guesses[snapshot.guesses.length - 1];
        setGuesses(snapshot.guesses);
        setStatus(snapshot.status);
        setAnswer(snapshot.answer ?? null);
        setInput("");
        setLoadError(null);
        if (newRow) {
          setRevealingRowIndex(snapshot.guesses.length - 1);
          setAnnouncement(
            "Guess " + snapshot.guesses.length + ": " + newRow.word.toUpperCase() + ". " + newRow.marks.join(", ") + ".",
          );
          playReveal(soundEnabled, newRow.marks);
        }
        if (puzzleMode === "archive") saveArchiveGame(puzzleDate, snapshot);
        if (snapshot.status !== "in_progress") completeGame(snapshot, puzzleDate, puzzleMode);
      } else {
        setGuesses(previousGuesses);
        setRevealingRowIndex(null);
        setInput(guess);
        setLoadError("Connection paused. Your guess is still here; try again when you're back online.");
      }
    } finally {
      submissionInFlightRef.current = false;
      setSubmitting(false);
    }
  }, [applySnapshot, completeGame, gameOver, getSessionId, guesses, input, loading, puzzleDate, puzzleMode, saveArchiveGame, savePracticeGame, soundEnabled, submitting, triggerShake]);

  const pressKey = useCallback((key: string) => {
    if (key === "ENTER") {
      void submitGuess();
      return;
    }
    if (key === "BACKSPACE") {
      if (!gameOver && !submitting && !loading) {
        setInput((value) => value.slice(0, -1));
        playKey(soundEnabled);
      }
      return;
    }
    if (/^[A-Z]$/.test(key) && input.length < 5 && !gameOver && !submitting && !loading) {
      setInput((value) => (value.length < 5 ? value + key.toLowerCase() : value));
      playKey(soundEnabled);
    }
  }, [gameOver, input.length, loading, soundEnabled, submitting, submitGuess]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialog || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.isContentEditable) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === "Enter") {
        event.preventDefault();
        const isMobileViewport = window.matchMedia("(max-width: 700px)").matches;
        if (!isMobileViewport || enterToSubmit) pressKey("ENTER");
      } else if (event.key === "Backspace") {
        event.preventDefault();
        pressKey("BACKSPACE");
      } else if (/^[a-zA-Z]$/.test(event.key)) {
        pressKey(event.key.toUpperCase());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, enterToSubmit, pressKey]);

  const getShareResultInput = useCallback((): ShareResultInput => ({
    puzzleDate,
    puzzleMode,
    status: status === "won" ? "won" : "lost",
    guesses: guesses.map(({ marks }) => ({ marks })),
    origin: window.location.origin,
  }), [guesses, puzzleDate, puzzleMode, status]);

  useEffect(() => {
    if (!shareCardKey || shareCardState?.key === shareCardKey) return;

    let active = true;
    const input = getShareResultInput();
    const filename = `kotoba-${puzzleMode === "archive" ? "archive-" : ""}${puzzleDate}.png`;

    void createShareResultCard(input, resolvedTheme === "light" ? "light" : "dark")
      .then((blob) => {
        const file = new File([blob], filename, { type: "image/png" });
        const previewUrl = URL.createObjectURL(blob);
        if (!active) {
          URL.revokeObjectURL(previewUrl);
          return;
        }
        if (shareCardUrlRef.current) URL.revokeObjectURL(shareCardUrlRef.current);
        shareCardUrlRef.current = previewUrl;
        setShareCardState({ key: shareCardKey, status: "ready", file, previewUrl });
      })
      .catch(() => {
        if (!active) return;
        setShareCardState({
          key: shareCardKey,
          status: "error",
          message: "The image preview couldn't be prepared. You can still copy or share the text result.",
        });
      });

    return () => {
      active = false;
    };
  }, [getShareResultInput, puzzleDate, puzzleMode, resolvedTheme, shareCardKey, shareCardState?.key]);

  useEffect(() => () => {
    if (shareCardUrlRef.current) URL.revokeObjectURL(shareCardUrlRef.current);
  }, []);

  const getShareResultText = useCallback(() => createShareResultText(getShareResultInput()), [getShareResultInput]);

  const handleShare = useCallback(async () => {
    const text = getShareResultText();
    try {
      if (navigator.share) {
        const canShareCard = shareCard !== null && navigator.canShare?.({ files: [shareCard.file] }) === true;
        try {
          await navigator.share(canShareCard && shareCard
            ? { files: [shareCard.file], title: "Kotoba result", text }
            : { title: "Kotoba result", text });
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
          if (canShareCard) {
            try {
              await navigator.share({ title: "Kotoba result", text });
              return;
            } catch (textShareError) {
              if (textShareError instanceof Error && textShareError.name === "AbortError") return;
            }
          }
        }
      }

      await copyShareResultText(text);
      toast("Result text copied.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast("Couldn't share the result. Try copying the text or saving the image.");
    }
  }, [getShareResultText, shareCard]);

  const handleCopyResult = useCallback(async () => {
    try {
      await copyShareResultText(getShareResultText());
      toast("Result text copied.");
    } catch {
      toast("Couldn't copy the result text.");
    }
  }, [getShareResultText]);

  const handleSaveShareCard = useCallback(() => {
    if (!shareCard) return;
    const link = document.createElement("a");
    link.href = shareCard.previewUrl;
    link.download = shareCard.file.name;
    link.click();
    toast("Share card saved.");
  }, [shareCard]);

  const chooseArchiveDate = useCallback((date: string) => {
    void refreshPuzzle("archive", date);
  }, [refreshPuzzle]);

  const typedCount = input.length;
  const attemptsUsed = guesses.length;
  const winRate = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  const dateText = dateLabel(puzzleDate);
  const initialLoading = loading && !puzzleDate;

  return (
    <main data-mode={puzzleMode} className={cn("kotoba-page mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-[clamp(20px,5.2vw,70px)] max-[700px]:px-[clamp(16px,5vw,26px)] max-[370px]:px-[14px]", !keyboardVisible && "kotoba-keyboard-hidden", enterToSubmit && "kotoba-enter-submit-enabled")}>
      <header className="kotoba-header flex min-h-[78px] items-center justify-between border-b border-border max-[700px]:min-h-[68px]">
        <div className="flex items-center gap-3 max-[700px]:gap-[9px]" role="img" aria-label="Kotoba daily word game">
          <Image
            src="/kotoba-mark-light.png"
            alt=""
            aria-hidden="true"
            width={2172}
            height={724}
            sizes="(max-width: 700px) 112px, 144px"
            className="kotoba-logo hidden h-auto w-[144px] dark:block max-[700px]:w-[112px] max-[370px]:w-[90px]"
          />
          <Image
            src="/kotoba-mark-dark.png"
            alt=""
            aria-hidden="true"
            width={2172}
            height={724}
            sizes="(max-width: 700px) 112px, 144px"
            className="kotoba-logo block h-auto w-[144px] dark:hidden max-[700px]:w-[112px] max-[370px]:w-[90px]"
          />
        </div>
        <nav className="flex items-center gap-[7px] max-[700px]:gap-0" aria-label="Game tools">
          <Button
            variant="ghost"
            size="icon"
            className="size-[38px] text-muted-foreground hover:text-foreground max-[700px]:size-[38px] max-[370px]:size-9"
            aria-label="Open past puzzles"
            title="Past puzzles"
            onClick={openArchive}
          >
            <History aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-[38px] text-muted-foreground hover:text-foreground max-[700px]:size-[38px] max-[370px]:size-9"
            aria-label="How to play"
            title="How to play"
            onClick={() => setDialog("help")}
          >
            <CircleHelp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-[38px] text-muted-foreground hover:text-foreground max-[700px]:size-[38px] max-[370px]:size-9"
            aria-label={user ? "Your account and synced progress" : "Sign in to sync progress"}
            title={user ? user.email ?? "Account" : "Sign in"}
            onClick={() => setAccountOpen(true)}
          >
            <UserRound aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-[38px] text-muted-foreground hover:text-foreground max-[700px]:size-[38px] max-[370px]:size-9"
            aria-label="Open settings"
            title="Settings"
            onClick={() => setDialog("settings")}
          >
            <Settings2 aria-hidden="true" />
          </Button>
        </nav>
      </header>

      <section className="kotoba-intro flex items-end justify-between gap-8 pt-[4px] pb-8 max-[700px]:block max-[700px]:pt-4 max-[700px]:pb-8" aria-labelledby="page-title">
        <div>
          <p className="kotoba-date m-0 mt-4 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">{dateText}</p>
          <h1 id="page-title" className="mt-2 mb-[6px] font-kotoba-serif text-[clamp(35px,4vw,46px)] leading-[1.06] font-normal tracking-[-.045em] text-foreground max-[700px]:text-[36px] max-[370px]:text-[32px]">{puzzleMode === "archive" ? "A word from before." : isExhausted ? "The word cycle is complete." : "Find today's word."}</h1>
          <p className="kotoba-subtitle m-0 text-[13px] leading-[1.6] text-muted-foreground max-[700px]:text-xs">
            {isExhausted
              ? "Every answer in the original set has been used once. New reviewed words will extend the calendar."
              : puzzleMode === "archive" ? "Five letters. Six chances. Play this date at your own pace." : "Five letters. Six chances. A little room to think."}
          </p>
        </div>
        {puzzleMode === "archive" ? (
          <Button className="kotoba-archive-return min-h-[38px] self-center text-foreground max-[700px]:mt-[17px]" variant="outline" onClick={() => void refreshPuzzle("daily")}>
            Back to today <ArrowRight data-icon="inline-end" />
          </Button>
        ) : !supabaseConfigured && (
          <div className="kotoba-intro-note mb-[3px] flex max-w-[340px] items-start gap-2.5 rounded-lg border border-[color-mix(in_oklch,var(--primary),transparent_70%)] bg-[color-mix(in_oklch,var(--primary),transparent_94%)] p-[11px_13px] max-[700px]:mt-[17px] max-[700px]:max-w-none" role="note">
            <span className="grid size-[17px] flex-none place-items-center rounded-full border border-primary font-kotoba-serif text-[11px] text-primary italic" aria-hidden="true">i</span>
            <p className="m-0 text-[11px] leading-[1.55] text-secondary-foreground">Preview mode: connect Supabase for the shared daily puzzle and full word list.</p>
          </div>
        )}
      </section>

      {(loadError || loading || puzzleMode === "archive" || !supabaseConfigured) && (
        <div className="kotoba-status flex items-center justify-between gap-3 pt-[25px] text-xs tracking-[.02em] text-muted-foreground max-[700px]:pt-[19px] max-[700px]:text-[10px]" role="status" aria-live="polite">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className={cn("size-1.5 rounded-full", loadError ? "bg-destructive" : supabaseConfigured ? "bg-[var(--tile-correct)]" : "bg-primary")} aria-hidden="true" />
            {loadError
              ? "Game service unavailable"
              : loading
                ? "Loading puzzle"
                : puzzleMode === "archive" ? "Past puzzle · replay" : "Preview puzzle"}
          </span>
          {puzzleMode === "archive" && (
            <Button className="kotoba-archive-return-mobile" variant="outline" onClick={() => void refreshPuzzle("daily")}>
              Back to today <ArrowRight data-icon="inline-end" />
            </Button>
          )}
        </div>
      )}

      <div className="kotoba-layout grid grid-cols-[minmax(0,1fr)_292px] items-start gap-[clamp(36px,6.5vw,82px)] pt-[10px] max-[850px]:grid-cols-[minmax(0,1fr)_258px] max-[850px]:gap-[30px] max-[700px]:grid-cols-[minmax(0,1fr)] max-[700px]:gap-[29px] max-[700px]:pt-0">
        <section className="kotoba-game-panel min-w-0" aria-label="Kotoba puzzle">
          <div className="kotoba-mobile-game-area">
          <div className="kotoba-board-meta mx-auto mb-[14px] flex w-full max-w-[350px] items-center justify-between">
            <span className="text-[9px] font-bold tracking-[.14em] text-muted-foreground uppercase">{puzzleMode === "archive" ? "ARCHIVE BOARD" : "TODAY'S BOARD"}</span>
            <span className="text-[9px] font-bold tracking-[.14em] text-foreground tabular-nums uppercase" aria-live="polite">
              {String(attemptsUsed).padStart(2, "0")} <span>/ 06</span>
            </span>
          </div>

          {loadError && (
            <div className="kotoba-load-error mx-auto mb-3 flex w-full max-w-[486px] items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-[11px] leading-[1.5] text-muted-foreground" role="status">
              <span>{loadError}</span>
              {supabaseConfigured && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const draft = input;
                    setLoading(true);
                    void refreshPuzzle(puzzleMode, puzzleMode === "archive" ? puzzleDate : undefined).finally(() => setInput(draft));
                  }}
                >
                  Retry <ArrowRight data-icon="inline-end" />
                </Button>
              )}
            </div>
          )}

          <motion.div
            layout
            className={cn("kotoba-board mx-auto grid w-full max-w-[350px] grid-rows-[repeat(6,1fr)] gap-[7px] [perspective:720px] max-[700px]:gap-[6px]", loading && "kotoba-sheen")}
            role="group"
            aria-label="Six guesses, five letters each"
            aria-busy={loading || submitting}
            animate={{ opacity: loading ? 0.62 : 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: "easeOut" }}
          >
            {Array.from({ length: MAX_GUESSES }, (_, rowIndex) => {
              const guessRow = guesses[rowIndex];
              const isInputRow = rowIndex === attemptsUsed && !gameOver;
              const isActiveRow = isInputRow && !loading;
              const revealThisRow = rowIndex === revealingRowIndex;
              const rowValue = guessRow?.word ?? (isInputRow ? input : "");
              return (
                <motion.div
                  key={rowIndex}
                  className={cn("kotoba-board-row grid grid-cols-5 gap-[7px] [transform-style:preserve-3d] max-[700px]:gap-[6px] motion-reduce:animate-none", shake && isActiveRow && "animate-row-shake", guessRow?.pending && "kotoba-sheen kotoba-sheen-check")}
                  role="group"
                  aria-label={"Guess " + (rowIndex + 1) + " of 6"}
                  aria-busy={guessRow?.pending ?? false}
                  animate={shake && isActiveRow ? { x: [0, -7, 7, -5, 5, 0] } : { x: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.36 }}
                >
                  {Array.from({ length: 5 }, (_, tileIndex) => {
                    const letter = rowValue[tileIndex] ?? "";
                    const mark = guessRow?.marks[tileIndex];
                    const tileName = letter
                      ? letter.toUpperCase() + (mark ? ", " + mark : ", not submitted")
                      : "empty";
                    return (
                      <motion.div
                        key={rowIndex + "-" + tileIndex + "-" + letter + "-" + (mark ?? "empty")}
                        className={cn(
                          "kotoba-tile grid aspect-square place-items-center rounded-lg border text-[clamp(23px,4vw,29px)] leading-none font-[650] text-foreground select-none [transform-style:preserve-3d] max-[700px]:rounded-lg max-[700px]:text-[clamp(22px,7vw,28px)]",
                          mark ? tileMarkClass(mark) : "border-[var(--tile-border)]",
                          letter && !mark && "animate-tile-enter border-[var(--tile-filled-border)] bg-card motion-reduce:animate-none",
                          initialLoading && "bg-muted/40",
                        )}
                        aria-label={tileName}
                        initial={mark && revealThisRow && !prefersReducedMotion ? { rotateX: -78, scale: 0.94 } : false}
                        animate={{ rotateX: 0, scale: 1 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.24,
                          delay: mark && revealThisRow && !prefersReducedMotion ? tileIndex * 0.055 : 0,
                          ease: "easeOut",
                        }}
                      >
                        {letter.toUpperCase()}
                      </motion.div>
                    );
                  })}
                </motion.div>
              );
            })}
          </motion.div>

          <p className="sr-only" aria-live="polite">{announcement}</p>

          <div className={cn("kotoba-keyboard mx-auto mt-3 flex w-full max-w-[486px] flex-col gap-[7px] transition-opacity duration-150 motion-reduce:transition-none max-[700px]:mt-[9.5px] max-[700px]:gap-[6px]", loading && "opacity-55")} role="group" aria-label="On-screen keyboard" aria-busy={loading}>
              {KEY_ROWS.map((row, rowIndex) => (
                <div className="flex justify-center gap-[6px] max-[850px]:gap-1 max-[700px]:gap-[clamp(3px,1.1vw,5px)] max-[370px]:gap-[3px]" key={rowIndex}>
                  {rowIndex === 2 && (
                    <button
                      type="button"
                      className={cn("kotoba-enter-key", keyboardKeyBaseClasses, keyboardActionClasses)}
                      aria-label="Submit guess"
                      disabled={gameOver || submitting || loading}
                      onClick={() => pressKey("ENTER")}
                    >
                      <span>ENTER</span>
                    </button>
                  )}
                  {row.split("").map((letter) => (
                    <button
                      type="button"
                      key={letter}
                      className={cn(
                        keyboardKeyBaseClasses,
                        keyboardLetterClasses,
                        keyboard[letter.toLowerCase()] && tileMarkClass(keyboard[letter.toLowerCase()]!),
                      )}
                      aria-label={letter + (keyboard[letter.toLowerCase()] ? ", " + keyboard[letter.toLowerCase()] : "")}
                      disabled={gameOver || submitting || loading}
                      onClick={() => pressKey(letter)}
                    >
                      {letter}
                    </button>
                  ))}
                  {rowIndex === 2 && (
                    <button
                      type="button"
                      className={cn(keyboardKeyBaseClasses, keyboardActionClasses, "[&_svg]:size-[17px]")}
                      aria-label="Delete letter"
                      disabled={gameOver || submitting || loading}
                      onClick={() => pressKey("BACKSPACE")}
                    >
                      <Delete aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
          </div>

          {submitting && <p className="sr-only" role="status">Checking your word…</p>}
          {gameOver && !isExhausted && (
            <p className={cn("kotoba-end-message mx-auto mt-1 text-center text-[11px] text-muted-foreground", loading && "invisible")}>
              {puzzleMode === "archive"
                ? "Archive replay complete · return to today whenever you like"
                : "Puzzle complete · " + (status === "won" ? "well found" : "come back tomorrow")}
            </p>
          )}

          {!gameOver && (
            <div className="kotoba-controls mx-auto mt-[17px] flex w-full max-w-[486px] items-center justify-between gap-3 max-[700px]:mt-[14px]">
              <span className="text-[11px] text-muted-foreground tabular-nums max-[700px]:text-[10px]">{loading ? "Opening puzzle…" : <>{keyboardVisible ? "Type or tap a letter" : "Type your guess"} <span className="px-[3px] text-primary" aria-hidden="true">·</span> {typedCount}/5</>}</span>
              <Button className="min-h-[38px] rounded-lg bg-primary px-[15px] text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground" onClick={() => void submitGuess()} disabled={submitting || loading || gameOver}>
                {loading ? "Opening" : submitting ? "Checking" : "Enter guess"}
                {!submitting && !loading && <ArrowRight data-icon="inline-end" />}
              </Button>
            </div>
          )}

          {isExhausted && (
            <div className={cn("kotoba-exhausted-card mx-auto mt-[18px] flex w-full max-w-[486px] items-center justify-between gap-4 rounded-lg border border-border bg-card px-[15px] py-[14px] transition-opacity duration-150 motion-reduce:transition-none max-[700px]:flex-wrap", loading && "opacity-55")} role="status">
              <div>
                <p className="m-0 mb-[3px] text-[8px] font-bold tracking-[.15em] text-muted-foreground">NO NEW DAILY WORDS SCHEDULED</p>
                <p className="m-0 text-[13px] leading-[1.6] text-muted-foreground max-[700px]:text-xs">Choose an earlier day from the archive to play again.</p>
              </div>
              <Button variant="outline" disabled={loading} onClick={openArchive}>Open archive <ArrowRight data-icon="inline-end" /></Button>
            </div>
          )}

          {gameOver && !isExhausted && (
            <div className={cn("kotoba-result-card mx-auto mt-[18px] flex w-full max-w-[486px] items-center justify-between gap-4 rounded-lg border border-border bg-card px-[15px] py-[14px] transition-opacity duration-150 motion-reduce:transition-none max-[700px]:flex-wrap", loading && "opacity-55")} role="status">
              <div>
                <p className="m-0 mb-[3px] text-[8px] font-bold tracking-[.15em] text-muted-foreground">{status === "won" ? "WELL FOUND" : "THE WORD WAS"}</p>
                <p className="m-0 font-kotoba-serif text-[23px] tracking-[.11em] text-foreground">{answer?.toUpperCase() ?? "—"}</p>
              </div>
              <Button variant="outline" className="kotoba-result-button text-foreground" disabled={loading} onClick={() => setDialog("result")}>
                Your result <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          )}
          </div>
        </section>

        <aside className="kotoba-sidebar flex flex-col gap-5 pt-[17px] max-[700px]:gap-4 max-[700px]:pt-0" aria-label="Puzzle notes">
          <Card className="kotoba-practice-card gap-0 overflow-visible rounded-lg border border-border bg-card py-0 text-foreground shadow-none ring-0">
            <CardHeader className="kotoba-practice-heading gap-[7px] rounded-t-lg px-5 pt-[19px] pb-[13px]">
              <p className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">A DAILY PRACTICE</p>
              <CardTitle className="kotoba-practice-title max-w-[235px] font-kotoba-serif text-[20px] leading-[1.15] font-normal tracking-[-.025em] text-foreground">Take it one row at a time.</CardTitle>
              <CardDescription className="kotoba-practice-description max-w-[236px] text-[11px] leading-[1.6] text-muted-foreground max-[700px]:max-w-[330px]">
                Each guess narrows the field. The colors keep track of what you&apos;ve learned.
              </CardDescription>
            </CardHeader>
            <CardContent className="kotoba-practice-content flex flex-col gap-[14px] px-5 pt-[3px] pb-[19px]">
              <div className="kotoba-progress-label flex items-center justify-between text-[11px] text-text-secondary">
                <span>Guesses used</span>
                <span>{attemptsUsed} <span className="text-muted-foreground">of 6</span></span>
              </div>
              <Progress
                value={(attemptsUsed / MAX_GUESSES) * 100}
                aria-label="Guesses used"
                className="kotoba-progress gap-0"
                trackClassName="h-[3px] rounded-none bg-muted"
                indicatorClassName="bg-primary"
              />
              <Separator className="kotoba-practice-divider bg-border" />
              <div className="kotoba-feedback-list flex flex-col gap-[11px]" aria-label="Letter feedback key">
                <FeedbackKey mark="correct" letter="A" description="Right letter, right place" />
                <FeedbackKey mark="present" letter="B" description="In the word, elsewhere" />
                <FeedbackKey mark="absent" letter="C" description="Not in today's word" />
              </div>
              <Separator className="kotoba-practice-divider bg-border" />
              <div className="kotoba-countdown flex items-end justify-between">
                <div>
                  <p className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">NEXT WORD IN</p>
                  <p className="mt-[5px] mb-0 text-[20px] tracking-[.06em] text-foreground tabular-nums" aria-live="off">
                    {nextResetAt ? countdownLabel(remaining) : "— — : — — : — —"}
                  </p>
                </div>
                <span className="pb-[3px] text-[9px] tracking-[.13em] text-muted-foreground">UTC</span>
              </div>
            </CardContent>
          </Card>

          <div className="kotoba-notebook px-px pt-[14px]">
            <div className="flex items-center justify-between">
              <span className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">YOUR NOTEBOOK</span>
              <Button variant="ghost" size="sm" className="kotoba-notebook-open h-6 min-h-6 gap-1 px-1.5 text-[10px] text-primary hover:text-foreground" onClick={() => setDialog("stats")}>
                Open <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
            <div className="kotoba-notebook-stats grid grid-cols-3 gap-[9px] pt-[14px]">
              <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[23px] font-normal text-foreground tabular-nums">{stats.currentStreak}</strong><span className="text-[9px] text-muted-foreground">streak</span></div>
              <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[23px] font-normal text-foreground tabular-nums">{stats.played ? winRate + "%" : "—"}</strong><span className="text-[9px] text-muted-foreground">win rate</span></div>
              <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[23px] font-normal text-foreground tabular-nums">{stats.played}</strong><span className="text-[9px] text-muted-foreground">played</span></div>
            </div>
            <p className="kotoba-notebook-note mt-[11px] mb-0 text-[9px] leading-[1.6] text-muted-foreground">{user ? "Your notebook syncs with your account." : "Your record stays in this browser until you sign in."}</p>
          </div>
          {!supabaseConfigured && (
            <p className="kotoba-preview-note mt-0 mb-0 border-t border-border pt-3 text-[9px] leading-[1.6] text-muted-foreground">
              The preview accepts five-letter entries. Supabase adds the curated guess list and shared daily word.
            </p>
          )}
        </aside>
      </div>

      <footer className="kotoba-footer mt-auto flex items-center justify-between gap-4 pt-[52px] pb-[22px] text-[8px] font-semibold tracking-[.14em] text-muted-foreground max-[700px]:items-start max-[700px]:flex-col max-[700px]:gap-[7px] max-[700px]:pt-[33px] max-[700px]:pb-[17px] max-[700px]:text-[7px]">
        <span>KOTOBA <span className="px-[3px] text-primary" aria-hidden="true">/</span> A SMALL DAILY WORD GAME</span>
        {/* <span>ONE SHARED WORD EACH UTC DAY · ARCHIVE REPLAYS INCLUDED</span> */}
      </footer>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent className="max-h-[min(85dvh,680px)] overflow-y-auto rounded-[12px] border border-border bg-card text-foreground shadow-dialog ring-0" showCloseButton={false}>
          <DialogHeader className="gap-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">{dialog === "stats" ? "YOUR NOTEBOOK" : dialog === "result" ? (puzzleMode === "archive" ? "ARCHIVE RESULT" : "DAILY RESULT") : dialog === "settings" ? "PREFERENCES" : "THE RULES"}</p>
                <DialogTitle className="mt-[6px] block font-kotoba-serif text-[25px] leading-normal font-normal tracking-[-.035em] text-foreground">
                  {dialog === "stats"
                    ? "Your word history"
                    : dialog === "result"
                      ? status === "won" ? "A word well met." : puzzleMode === "archive" ? "One for the next archive." : "Another word tomorrow."
                      : dialog === "settings" ? "Settings" : "How to play"}
                </DialogTitle>
              </div>
              <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" aria-label="Close dialog" onClick={() => setDialog(null)}>
                <X />
              </Button>
            </div>
            <DialogDescription className={cn("text-[11px] leading-[1.5] text-muted-foreground", dialog === "result" && "kotoba-result-dialog-description")}>
              {dialog === "stats"
                ? user ? "A private tally, synced to your account." : "A private tally, kept on this device."
                : dialog === "result"
                  ? "The board is yours to share if you like."
                  : dialog === "settings"
                    ? "Set the way Kotoba looks and feels."
                    : "Six guesses to find a five-letter word, refreshed at midnight UTC."}
            </DialogDescription>
          </DialogHeader>

          {dialog === "settings" && (
            <div className="flex flex-col gap-[13px] pt-[7px]">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-[3px]">
                  <span className="text-xs font-medium text-foreground">Appearance</span>
                  <span className="text-[10px] text-muted-foreground">Switch between light and dark</span>
                </div>
                <ThemeToggle />
              </div>
              <Separator className="bg-border" />
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-[3px]">
                  <span className="text-xs font-medium text-foreground">Sound</span>
                  <span className="text-[10px] text-muted-foreground">Tile and win sounds</span>
                </div>
                <Toggle
                  className="size-[38px] text-muted-foreground hover:text-foreground"
                  pressed={soundEnabled}
                  onPressedChange={setSoundEnabled}
                  aria-label={soundEnabled ? "Mute sound" : "Turn sound on"}
                  title={soundEnabled ? "Mute sound" : "Turn sound on"}
                >
                  {soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
                </Toggle>
              </div>
              <div className="flex items-center justify-between gap-4 max-[700px]:hidden">
                <div className="flex flex-col gap-[3px]">
                  <span className="text-xs font-medium text-foreground">On-screen keyboard</span>
                  <span className="text-[10px] text-muted-foreground">Show or hide the letter keys</span>
                </div>
                <Toggle
                  className="size-[38px] text-muted-foreground hover:text-foreground"
                  pressed={keyboardVisible}
                  onPressedChange={setKeyboardVisible}
                  aria-label={keyboardVisible ? "Hide on-screen keyboard" : "Show on-screen keyboard"}
                  title={keyboardVisible ? "Hide on-screen keyboard" : "Show on-screen keyboard"}
                >
                  {keyboardVisible ? <Keyboard aria-hidden="true" /> : <KeyboardOff aria-hidden="true" />}
                </Toggle>
              </div>
              <div className="hidden items-center justify-between gap-4 max-[700px]:flex">
                <div className="flex flex-col gap-[3px]">
                  <span className="text-xs font-medium text-foreground">On-screen keyboard</span>
                  <span className="text-[10px] text-muted-foreground">Always open on mobile</span>
                </div>
                <Keyboard aria-hidden="true" className="size-5 text-muted-foreground" />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-[3px]">
                  <span className="text-xs font-medium text-foreground">Enter key submits</span>
                  <span className="text-[10px] text-muted-foreground">
                    {enterToSubmit ? "On mobile, Enter submits and hides the on-screen key." : "Keep the on-screen Enter key on mobile."}
                  </span>
                </div>
                <Toggle
                  className="size-[38px] text-muted-foreground hover:text-foreground"
                  pressed={enterToSubmit}
                  onPressedChange={setEnterToSubmit}
                  aria-label="Use Enter to submit"
                  title="Use Enter to submit"
                >
                  <CornerDownLeft aria-hidden="true" />
                </Toggle>
              </div>
              <Separator className="bg-border" />
              <Button variant="outline" className="min-h-[40px] w-full justify-between" onClick={() => setDialog("stats")}>
                <span className="inline-flex items-center gap-2"><BarChart3 aria-hidden="true" /> Your statistics</span>
                <ArrowRight aria-hidden="true" />
              </Button>
              <a
                href="https://github.com/aswanth6000/kotoba"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                Source on GitHub <ArrowRight className="size-3 -rotate-45" aria-hidden="true" />
              </a>
            </div>
          )}

          {dialog === "help" && (
            <div className="flex flex-col gap-[17px] pt-[7px]">
              <div className="grid grid-cols-[27px_minmax(0,1fr)] items-start gap-[11px]"><span className="pt-0.5 text-[9px] font-bold tracking-[.1em] text-primary">01</span><p className="m-0 text-xs leading-[1.6] text-dialog-text">Enter any five-letter word, then press <kbd className="rounded border border-border px-[5px] py-[2px] text-[9px] text-foreground">ENTER</kbd>.</p></div>
              <div className="grid grid-cols-[27px_minmax(0,1fr)] items-start gap-[11px]"><span className="pt-0.5 text-[9px] font-bold tracking-[.1em] text-primary">02</span><p className="m-0 text-xs leading-[1.6] text-dialog-text">Green marks the right letter in the right place.</p></div>
              <div className="grid grid-cols-[27px_minmax(0,1fr)] items-start gap-[11px]"><span className="pt-0.5 text-[9px] font-bold tracking-[.1em] text-primary">03</span><p className="m-0 text-xs leading-[1.6] text-dialog-text">Gold marks a letter in the word, in another place.</p></div>
              <div className="grid grid-cols-[27px_minmax(0,1fr)] items-start gap-[11px]"><span className="pt-0.5 text-[9px] font-bold tracking-[.1em] text-primary">04</span><p className="m-0 text-xs leading-[1.6] text-dialog-text">Six rows. One shared answer. A fresh word at 00:00 UTC.</p></div>
              <Separator className="bg-border" />
              <div className="flex flex-col gap-[11px]">
                <FeedbackKey mark="correct" letter="W" description="Correct position" />
                <FeedbackKey mark="present" letter="O" description="Somewhere else" />
                <FeedbackKey mark="absent" letter="R" description="Not in the word" />
              </div>
              <p className="m-0 text-[10px] leading-[1.6] text-muted-foreground">Your daily streak stays separate from archive replays. Sound can be switched off at any time.</p>
            </div>
          )}

          {dialog === "stats" && (
            <div className="flex flex-col gap-[17px] pt-[7px]">
              <ToggleGroup
                value={[statsFilter]}
                onValueChange={(values) => {
                  const [nextFilter] = values;
                  if (nextFilter && isStatsFilter(nextFilter)) setStatsFilter(nextFilter);
                }}
                spacing={0}
                className="kotoba-stats-filter grid w-full grid-cols-3 rounded-lg border border-border bg-muted p-1"
                aria-label="Filter notebook statistics"
              >
                <ToggleGroupItem value="all-time" className="min-h-[34px] h-[34px] w-full rounded-md px-2 text-[10px] font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm">All time</ToggleGroupItem>
                <ToggleGroupItem value="daily" className="min-h-[34px] h-[34px] w-full rounded-md px-2 text-[10px] font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm">Daily</ToggleGroupItem>
                <ToggleGroupItem value="archive" className="min-h-[34px] h-[34px] w-full rounded-md px-2 text-[10px] font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm">Archive</ToggleGroupItem>
              </ToggleGroup>
              <div className={cn("grid gap-[10px]", statsFilter === "daily" ? "grid-cols-2" : "grid-cols-3")}>
                <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[25px] font-normal text-foreground tabular-nums">{notebookPlayed}</strong><span className="text-[9px] text-muted-foreground">played</span></div>
                <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[25px] font-normal text-foreground tabular-nums">{notebookPlayed ? notebookWinRate + "%" : "—"}</strong><span className="text-[9px] text-muted-foreground">win rate</span></div>
                {statsFilter === "daily" ? (
                  <>
                    <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[25px] font-normal text-foreground tabular-nums">{stats.currentStreak}</strong><span className="text-[9px] text-muted-foreground">current streak</span></div>
                    <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[25px] font-normal text-foreground tabular-nums">{stats.bestStreak}</strong><span className="text-[9px] text-muted-foreground">best streak</span></div>
                  </>
                ) : (
                  <div className="flex flex-col gap-[3px]"><strong className="font-kotoba-serif text-[25px] font-normal text-foreground tabular-nums">{notebookWins}</strong><span className="text-[9px] text-muted-foreground">wins</span></div>
                )}
              </div>
              <Separator className="bg-border" />
              <div>
                <p className="m-0 mb-[10px] text-[9px] font-bold tracking-[.12em] text-muted-foreground">WINNING GUESS DISTRIBUTION</p>
                <div className="flex flex-col gap-2">
                  {notebookDistribution.map((count, index) => (
                    <div className="grid grid-cols-[14px_minmax(0,1fr)_18px] items-center gap-2 text-[10px] text-muted-foreground tabular-nums" key={index}>
                      <span>{index + 1}</span>
                      <Progress
                        value={notebookWins ? Math.max((count / Math.max(...notebookDistribution, 1)) * 100, count ? 12 : 0) : 0}
                        aria-label={"Won in " + (index + 1) + " guesses: " + count}
                        className="gap-0"
                        trackClassName="h-[13px] rounded-[4px] bg-distribution-track"
                        indicatorClassName="rounded-[4px] bg-[var(--tile-correct)]"
                      />
                      <strong className="text-right text-[10px] font-medium text-foreground">{count}</strong>
                    </div>
                  ))}
                </div>
              </div>
              <Separator className="bg-border" />
              <section aria-label="Recent game history">
                <div className="mb-[10px] flex items-center justify-between gap-3">
                  <p className="m-0 text-[9px] font-bold tracking-[.12em] text-muted-foreground">RECENT GAMES</p>
                  <span className="text-[9px] text-muted-foreground tabular-nums">{notebookPlayed} completed</span>
                </div>
                {notebookHistory.length === 0 ? (
                  <p className="m-0 text-[10px] leading-[1.6] text-muted-foreground">
                    {statsFilter === "daily" ? "No daily games yet." : statsFilter === "archive" ? "No archive replays yet." : "No games played yet."}
                  </p>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {notebookHistory.slice(0, 5).map((entry) => (
                        <li className="flex items-center justify-between gap-3 text-[10px]" key={entry.mode + ":" + entry.date}>
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <span className="truncate text-foreground">{archiveDateLabel(entry.date)}</span>
                            <span className="flex-none text-[8px] uppercase tracking-[.08em] text-muted-foreground">{entry.mode}</span>
                          </span>
                          <span className={entry.status === "won" ? "flex-none text-primary" : "flex-none text-muted-foreground"}>{notebookResultLabel(entry)}</span>
                        </li>
                    ))}
                  </ul>
                )}
              </section>
              <p className="m-0 text-[10px] leading-[1.6] text-muted-foreground">{user ? "Daily results and archive replays sync with your account." : "Daily stats and archive replays stay on this device until you sign in."}</p>
            </div>
          )}

          {dialog === "result" && (
            <div className="kotoba-result-dialog-body flex flex-col gap-[17px] pt-[7px]">
              <div className="kotoba-result-summary flex items-center gap-[14px]">
                <div className="grid size-[42px] place-items-center rounded-full border border-border text-primary [&_svg]:size-[17px]" aria-hidden="true">{status === "won" ? <Check /> : <X />}</div>
                <div>
                  <p className="m-0 mb-[3px] text-[8px] font-bold tracking-[.15em] text-muted-foreground">{status === "won" ? "FOUND IN " + guesses.length + (guesses.length === 1 ? " GUESS" : " GUESSES") : "BETTER LUCK NEXT TIME"}</p>
                  <p className="m-0 font-kotoba-serif text-[26px] tracking-[.11em] text-foreground">{answer?.toUpperCase() ?? "—"}</p>
                </div>
              </div>
              <div className="kotoba-result-share-preview mx-auto w-full max-w-[240px] overflow-hidden rounded-[9px] border border-border bg-background shadow-sm">
                {shareCard ? (
                  <Image
                    src={shareCard.previewUrl}
                    alt={`Spoiler-free ${puzzleMode === "archive" ? "archive" : "daily"} result card for ${dateLabel(puzzleDate)}, score ${status === "won" ? guesses.length : "X"} of 6.`}
                    width={1080}
                    height={1350}
                    unoptimized
                    className="block h-auto w-full"
                  />
                ) : (
                  <div className="grid aspect-[4/5] place-content-center justify-items-center gap-3 px-5 text-center" role="status" aria-live="polite">
                    {shareCardLoading ? <LoaderCircle className="size-5 animate-spin text-primary" aria-hidden="true" /> : <Share2 className="size-5 text-muted-foreground" aria-hidden="true" />}
                    <span className="text-[10px] leading-[1.5] text-muted-foreground">
                      {shareCardLoading ? "Preparing your share card…" : "The image preview is unavailable."}
                    </span>
                  </div>
                )}
              </div>
              {shareCardError && <p className="m-0 text-[10px] leading-[1.5] text-muted-foreground" role="status">{shareCardError}</p>}
              <div className="kotoba-result-countdown flex items-center justify-between border-t border-border pt-3">
                <span className="text-[9px] tracking-[.12em] text-muted-foreground">{puzzleMode === "archive" ? "ARCHIVE RESULT" : "NEXT WORD IN"}</span>
                {puzzleMode === "archive" ? (
                  <strong className="text-[11px] font-medium tracking-[.06em] text-foreground">{dateLabel(puzzleDate)}</strong>
                ) : (
                  <strong className="text-base font-medium tracking-[.06em] text-foreground tabular-nums">{nextResetAt ? countdownLabel(remaining) : "— — : — — : — —"}</strong>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Button className="min-h-10 w-full bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground" onClick={() => void handleShare()} disabled={shareCardLoading}>
                  {shareCardLoading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Share2 aria-hidden="true" />}
                  Share result
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="min-h-10" onClick={() => void handleCopyResult()}>
                    <Copy aria-hidden="true" /> Copy text
                  </Button>
                  <Button variant="outline" className="min-h-10" onClick={handleSaveShareCard} disabled={!shareCard}>
                    <Download aria-hidden="true" /> Save image
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ArchiveDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        sessionId={archiveSessionId || storedSessionId || ""}
        onSelect={chooseArchiveDate}
      />
      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} user={user} />
    </main>
  );
}
