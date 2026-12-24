"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Circle, Clock3, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getArchiveDays } from "@/lib/supabase/game-api";
import { supabaseConfigured } from "@/lib/supabase/client";
import { useGameStore } from "@/lib/game-store";

const PAGE_SIZE = 30;

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00.000Z"));
}

export function ArchiveDialog({
  open,
  onOpenChange,
  sessionId,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  onSelect: (date: string) => void;
}) {
  const archiveGames = useGameStore((state) => state.archiveGames);
  const completedDays = useGameStore((state) => state.completedDays);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    dates: string[];
    hasMore: boolean;
    error: string | null;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = sessionId + ":" + page + ":" + retry;
  const currentResult = result?.key === requestKey ? result : null;
  const dates = currentResult?.dates ?? [];
  const hasMore = currentResult?.hasMore ?? false;
  const error = currentResult?.error ?? null;
  const loading = open && supabaseConfigured && !currentResult;

  useEffect(() => {
    if (!open || !supabaseConfigured || !sessionId) return;
    let active = true;
    void getArchiveDays(sessionId, page)
      .then((response) => {
        if (!active) return;
        setResult({ key: requestKey, dates: response.dates, hasMore: response.hasMore, error: null });
      })
      .catch(() => {
        if (active) setResult({ key: requestKey, dates: [], hasMore: false, error: "The archive is unavailable right now. Try again in a moment." });
      });
    return () => { active = false; };
  }, [open, page, requestKey, sessionId]);

  const chooseDate = (date: string) => {
    onOpenChange(false);
    onSelect(date);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(calc(100vw_-_32px),520px)] max-w-[520px] sm:max-w-[520px] max-h-[min(85dvh,680px)] overflow-y-auto rounded-[12px] border border-border bg-card text-foreground shadow-dialog ring-0" showCloseButton={false}>
        <DialogHeader className="gap-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="m-0 text-[9px] leading-[1.5] font-bold tracking-[.16em] text-muted-foreground uppercase">THE BACK CATALOGUE</p>
              <DialogTitle className="mt-[6px] block font-kotoba-serif text-[25px] leading-normal font-normal tracking-[-.035em] text-foreground">Play a past day</DialogTitle>
            </div>
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" aria-label="Close archive" onClick={() => onOpenChange(false)}>
              <X />
            </Button>
          </div>
          <DialogDescription className="text-[11px] leading-[1.5] text-muted-foreground">
            Each date keeps its own board. Replays never change your daily streak.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-[100px] flex-col gap-[13px] pt-[7px]">
          {!supabaseConfigured ? (
            <p className="m-0 text-xs leading-[1.6] text-muted-foreground">Connect the Supabase game service to open past puzzles.</p>
          ) : loading ? (
            <div className="max-h-[min(54dvh,430px)] overflow-hidden border-t border-border kotoba-sheen" role="status" aria-label="Loading archive dates" aria-busy="true">
              <span className="sr-only">Finding the earlier words…</span>
              {Array.from({ length: 5 }, (_, index) => (
                <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_18px] items-center gap-[14px] border-b border-border px-[2px] py-3 max-[370px]:grid-cols-[minmax(0,1fr)_18px] max-[370px]:gap-x-2.5 max-[370px]:gap-y-[5px]" key={index} aria-hidden="true">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="size-[15px] flex-none rounded-full bg-muted" />
                    <span className={"h-3 rounded-sm bg-muted " + (index % 2 === 0 ? "w-[min(38vw,160px)]" : "w-[min(32vw,132px)]")} />
                  </span>
                  <span className="h-2.5 w-[min(23vw,90px)] rounded-sm bg-muted max-[370px]:col-[1] max-[370px]:row-[2]" />
                  <span className="size-[14px] rounded-sm bg-muted max-[370px]:col-[2] max-[370px]:row-span-2 max-[370px]:row-start-1" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex items-center justify-between gap-[14px] py-2" role="alert">
              <p className="m-0 text-xs leading-[1.5] text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>
                Try again <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          ) : dates.length === 0 ? (
            <div className="grid min-h-[120px] place-content-center justify-items-center gap-[10px] text-center">
              <CalendarDays className="size-[23px] text-primary" aria-hidden="true" />
              <p className="m-0 max-w-[230px] text-xs leading-[1.6] text-muted-foreground">Your archive begins after the first daily puzzle.</p>
            </div>
          ) : (
            <div className="max-h-[min(54dvh,430px)] overflow-y-auto border-t border-border" aria-label="Past daily puzzles">
              {dates.map((date) => {
                const replay = archiveGames[date];
                const daily = completedDays[date];
                const replayDone = replay?.status === "won" || replay?.status === "lost";
                return (
                  <button type="button" className="group grid w-full grid-cols-[minmax(0,1fr)_auto_18px] items-center gap-[14px] border-b border-border bg-transparent px-[2px] py-3 text-left text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 max-[370px]:grid-cols-[minmax(0,1fr)_18px] max-[370px]:gap-x-2.5 max-[370px]:gap-y-[5px]" key={date} onClick={() => chooseDate(date)}>
                    <span className="inline-flex min-w-0 items-center gap-2 text-xs group-hover:text-primary group-focus-visible:text-primary max-[370px]:text-[11px]">
                      <CalendarDays className="size-[15px] flex-none text-muted-foreground" aria-hidden="true" />
                      {formatDate(date)}
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-2 whitespace-nowrap text-[10px] text-muted-foreground max-[370px]:col-[1] max-[370px]:row-[2]">
                      {replayDone ? (
                        <><Check className="size-[13px] text-primary" aria-hidden="true" /> Replay complete</>
                      ) : replay?.guesses.length ? (
                        <><Clock3 className="size-[13px] text-primary" aria-hidden="true" /> In progress</>
                      ) : daily ? (
                        <><Check className="size-[13px] text-primary" aria-hidden="true" /> Daily played</>
                      ) : (
                        <><Circle className="size-[13px] text-primary" aria-hidden="true" /> Unplayed</>
                      )}
                    </span>
                    <ArrowRight className="size-[15px] text-muted-foreground max-[370px]:col-[2] max-[370px]:row-span-2 max-[370px]:row-start-1" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}

          {supabaseConfigured && dates.length > 0 && !loading && !error && (
            <div className="flex items-center justify-between gap-[10px] text-[10px] text-muted-foreground">
              <span>Page {page + 1} · newest first</span>
              <div className="flex gap-[7px]">
                <Button variant="outline" size="sm" className="min-h-[30px] text-[10px]" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
                  <ArrowLeft data-icon="inline-start" /> Newer
                </Button>
                <Button variant="outline" size="sm" className="min-h-[30px] text-[10px]" disabled={!hasMore || dates.length < PAGE_SIZE} onClick={() => setPage((value) => value + 1)}>
                  Older <ArrowRight data-icon="inline-end" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
