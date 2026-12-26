import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const ANSWER_COUNT = 2309;
const ARCHIVE_PAGE_SIZE = 30;
const ARCHIVE_BACKFILL_DAYS = 30;
const DAILY_SCHEDULE_COUNT = ANSWER_COUNT - ARCHIVE_BACKFILL_DAYS;
const EPOCH = Deno.env.get("DAILY_PUZZLE_EPOCH") ?? "2026-12-24";
const USER_CACHE_TTL_MS = 60_000;
const USER_CACHE_MAX_SIZE = 200;
const userCache = new Map<string, { userId: string; expiresAt: number }>();

type GameMode = "daily" | "archive";
type SavedGame = {
  guesses: { word: string; marks: string[] }[];
  status: "in_progress" | "won" | "lost";
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00.000Z");
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return value;
}

function utcPuzzleDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function nextUtcMidnight(puzzleDate: string) {
  const [year, month, day] = puzzleDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString();
}

function dayOffset(puzzleDate: string) {
  const current = Date.parse(puzzleDate + "T00:00:00.000Z");
  const start = Date.parse(EPOCH + "T00:00:00.000Z");
  if (!Number.isFinite(start)) throw new Error("DAILY_PUZZLE_EPOCH must be an ISO date");
  return Math.floor((current - start) / 86_400_000);
}

function archiveStartDate() {
  const start = Date.parse(EPOCH + "T00:00:00.000Z");
  if (!Number.isFinite(start)) throw new Error("DAILY_PUZZLE_EPOCH must be an ISO date");
  return new Date(start - ARCHIVE_BACKFILL_DAYS * 86_400_000).toISOString().slice(0, 10);
}

function tokenRole(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    return JSON.parse(decoded).role ?? null;
  } catch {
    return null;
  }
}

function tokenExpiresAt(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const expiresAt = JSON.parse(decoded).exp;
    return typeof expiresAt === "number" && Number.isFinite(expiresAt)
      ? expiresAt * 1000
      : null;
  } catch {
    return null;
  }
}

async function authenticatedUserId(request: Request, projectUrl: string, publicKey: string) {
  const header = request.headers.get("Authorization");
  const token = header?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || tokenRole(token) !== "authenticated") return null;

  const now = Date.now();
  const cached = userCache.get(token);
  if (cached && cached.expiresAt > now) return cached.userId;
  if (cached) userCache.delete(token);

  const authClient = createClient(projectUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) throw new Error("Your sign-in session expired. Please sign in again.");

  const storedAt = Date.now();
  for (const [cachedToken, value] of userCache) {
    if (value.expiresAt <= storedAt) userCache.delete(cachedToken);
  }
  while (userCache.size >= USER_CACHE_MAX_SIZE) {
    const oldestToken = userCache.keys().next().value;
    if (!oldestToken) break;
    userCache.delete(oldestToken);
  }
  const expiresAt = Math.min(
    storedAt + USER_CACHE_TTL_MS,
    tokenExpiresAt(token) ?? storedAt + USER_CACHE_TTL_MS,
  );
  if (expiresAt > storedAt) userCache.set(token, { userId: data.user.id, expiresAt });
  return data.user.id;
}

async function loadAllAccountProgress(supabase: ReturnType<typeof createClient>, userId: string) {
  const rows: { puzzle_date: string; mode: GameMode; guesses: SavedGame["guesses"]; status: SavedGame["status"] }[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase
      .from("account_progress")
      .select("puzzle_date,mode,guesses,status")
      .eq("user_id", userId)
      .order("puzzle_date", { ascending: false })
      .order("mode", { ascending: true })
      .range(start, start + 499);
    if (error) throw new Error("Could not read saved progress.");
    rows.push(...(data ?? []) as typeof rows);
    if (!data || data.length < 500) break;
  }
  return rows.map((row) => ({
    puzzleDate: row.puzzle_date,
    mode: row.mode,
    guesses: row.guesses,
    status: row.status,
  }));
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405);

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? request.headers.get("apikey");
  if (!projectUrl || !serviceKey || !publicKey) return reply({ error: "The game service is not configured." }, 503);

  let body: { action?: unknown; sessionId?: unknown; guess?: unknown; mode?: unknown; puzzleDate?: unknown; page?: unknown };
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Send a JSON request body." }, 400);
  }
  if (!isUuid(body.sessionId)) return reply({ error: "A valid session ID is required." }, 400);
  if (!["game", "guess", "archive", "sync"].includes(String(body.action))) {
    return reply({ error: "Unknown game action." }, 400);
  }

  const supabase = createClient(projectUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const today = utcPuzzleDate();

  try {
    const userId = body.action === "archive"
      ? null
      : await authenticatedUserId(request, projectUrl, publicKey);

    if (body.action === "sync") {
      if (!userId) return reply({ error: "Sign in to sync your progress." }, 401);

      const anonymousRows: { puzzle_date: string; mode: GameMode; guesses: SavedGame["guesses"]; status: SavedGame["status"] }[] = [];
      for (let start = 0; ; start += 500) {
        const { data, error } = await supabase
          .from("daily_sessions")
          .select("puzzle_date,mode,guesses,status")
          .eq("session_id", body.sessionId)
          .order("puzzle_date", { ascending: false })
          .order("mode", { ascending: true })
          .range(start, start + 499);
        if (error) throw new Error("Could not import this device's progress.");
        anonymousRows.push(...(data ?? []) as typeof anonymousRows);
        if (!data || data.length < 500) break;
      }

      const importedRows = anonymousRows.map((row) => ({
        user_id: userId,
        puzzle_date: row.puzzle_date,
        mode: row.mode,
        guesses: row.guesses,
        status: row.status,
      }));
      for (let start = 0; start < importedRows.length; start += 500) {
        const { error } = await supabase.from("account_progress").upsert(
          importedRows.slice(start, start + 500),
          { onConflict: "user_id,puzzle_date,mode", ignoreDuplicates: true },
        );
        if (error) throw new Error("Could not sync this device's progress.");
      }

      return reply({ progress: await loadAllAccountProgress(supabase, userId) });
    }

    if (body.action === "archive") {
      const page = Number(body.page ?? 0);
      if (!Number.isInteger(page) || page < 0 || page > 1000) return reply({ error: "Invalid archive page." }, 400);
      const latestOffset = Math.min(dayOffset(today) - 1, DAILY_SCHEDULE_COUNT - 1);
      const firstPageOffset = latestOffset - (page * ARCHIVE_PAGE_SIZE);
      const dates: string[] = [];
      for (let index = 0; index < ARCHIVE_PAGE_SIZE; index += 1) {
        const puzzleOffset = firstPageOffset - index;
        if (puzzleOffset < -ARCHIVE_BACKFILL_DAYS) break;
        dates.push(new Date(Date.parse(EPOCH + "T00:00:00.000Z") + puzzleOffset * 86_400_000).toISOString().slice(0, 10));
      }
      return reply({
        dates,
        page,
        hasMore: firstPageOffset - ARCHIVE_PAGE_SIZE >= -ARCHIVE_BACKFILL_DAYS,
      });
    }

    const mode: GameMode = body.mode === "archive" ? "archive" : "daily";
    let puzzleDate: string;
    if (mode === "daily") {
      puzzleDate = today;
    } else {
      const requestedDate = parseIsoDate(body.puzzleDate);
      if (!requestedDate || requestedDate >= today || requestedDate < archiveStartDate()) {
        return reply({ error: "Choose a past archive date." }, 400);
      }
      puzzleDate = requestedDate;
    }

    const puzzleOffset = dayOffset(puzzleDate);
    if (puzzleOffset < -ARCHIVE_BACKFILL_DAYS || (puzzleOffset < 0 && mode !== "archive")) {
      return reply({ error: "There is no puzzle for that date." }, 404);
    }
    if (puzzleOffset >= DAILY_SCHEDULE_COUNT) {
      if (body.action === "game" && mode === "daily") {
        return reply({
          puzzleDate: today,
          nextResetAt: nextUtcMidnight(today),
          guesses: [],
          status: "in_progress",
          answer: null,
          exhausted: true,
        });
      }
      return reply({ error: "No answer is scheduled for that date." }, 404);
    }
    const scheduledDay = puzzleOffset < 0 ? ANSWER_COUNT + puzzleOffset : puzzleOffset;

    if (body.action === "game") {
      const { data: schedule, error: scheduleError } = await supabase
        .from("daily_schedule")
        .select("source_order")
        .eq("cycle_day", scheduledDay)
        .single();
      if (scheduleError || !schedule) throw new Error("The daily schedule is not seeded.");

      const { data: answerRow, error: answerError } = await supabase
        .from("answer_pool")
        .select("word")
        .eq("source_order", schedule.source_order)
        .single();
      if (answerError || !answerRow) throw new Error("The scheduled answer is unavailable.");

      let session: SavedGame | null = null;
      if (userId) {
        const { data, error } = await supabase
          .from("account_progress")
          .select("guesses,status")
          .eq("user_id", userId)
          .eq("puzzle_date", puzzleDate)
          .eq("mode", mode)
          .maybeSingle();
        if (error) throw new Error("Could not restore this game.");
        session = data as SavedGame | null;
      }
      if (!session) {
        const { data, error } = await supabase
          .from("daily_sessions")
          .select("guesses,status")
          .eq("session_id", body.sessionId)
          .eq("puzzle_date", puzzleDate)
          .eq("mode", mode)
          .maybeSingle();
        if (error) throw new Error("Could not restore this game.");
        session = data as SavedGame | null;
      }

      const isEnded = session?.status === "won" || session?.status === "lost";
      return reply({
        puzzleDate,
        nextResetAt: nextUtcMidnight(today),
        guesses: session?.guesses ?? [],
        status: session?.status ?? "in_progress",
        answer: isEnded ? answerRow.word : null,
      });
    }

    if (typeof body.guess !== "string") return reply({ error: "A guess is required." }, 400);
    const guess = body.guess.trim().toLowerCase();
    if (!/^[a-z]{5}$/.test(guess)) return reply({ accepted: false, code: "invalid-length" });

    const { data, error } = await supabase.rpc("submit_game_guess_scheduled", {
      p_session_id: body.sessionId,
      p_user_id: userId,
      p_puzzle_date: puzzleDate,
      p_mode: mode,
      p_guess: guess,
      p_cycle_day: scheduledDay,
    });
    if (error) throw new Error("Could not save this guess.");
    return reply(data);
  } catch (error) {
    console.error("daily-wordle request failed", error);
    const message = error instanceof Error ? error.message : "The game service could not complete that request.";
    const status = message.includes("session expired") ? 401 : 503;
    return reply({ error: status === 401 ? message : "The game service could not complete that request." }, status);
  }
});
