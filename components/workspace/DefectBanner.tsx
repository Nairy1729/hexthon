"use client";

import { CheckCircle2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { DebugStateDto } from "@/lib/session/debug-summary";
import { formatDurationSec } from "@/lib/session/summary";
import { cn } from "@/lib/utils";

function useElapsedSec(sinceIso: string, running: boolean): number {
  const since = new Date(sinceIso).getTime();
  // Null until mounted: the server and the first client render must agree, and
  // a clock read during render would differ by the seconds hydration takes.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  if (now === null) return 0;
  return Math.max(0, Math.floor((now - since) / 1000));
}

/**
 * Replaces the phase card in `bug_injected` and `debugging`. Amber while the
 * defect is open, emerald once a run passed every test. It is part of the
 * layout, not a toast, so it stays until the session ends.
 */
export function DefectBanner({
  debug,
  debugging,
  onSubmit,
}: {
  debug: DebugStateDto;
  /** True once a prompt or run has started the debugging phase. */
  debugging: boolean;
  onSubmit: () => void;
}) {
  const resolved = debug.debugResolvedAt !== null;
  const elapsed = useElapsedSec(debug.injectedAt, !resolved);
  const baseline = debug.baseline;

  if (resolved) {
    return (
      <div
        role="status"
        className="flex shrink-0 items-center justify-between gap-3 border-b border-l-4 border-emerald-600/30 border-l-emerald-600 bg-emerald-600/10 px-3 py-2"
      >
        <div className="flex min-w-0 items-start gap-2">
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            Defect fixed — all <span className="font-mono">{baseline?.total ?? 0}</span> tests
            pass. Submit when ready.
          </p>
        </div>
        <Button type="button" size="sm" onClick={onSubmit}>
          Submit
        </Button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={cn(
        "flex shrink-0 flex-col gap-1 border-b border-l-4 border-amber-600/30 border-l-amber-600 bg-amber-600/10 px-3 py-2",
      )}
    >
      <div className="flex items-start gap-2">
        <TriangleAlert
          className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
            A defect was introduced into your solution
          </p>
          {baseline ? (
            <p className="text-xs text-muted-foreground">
              <span className="font-mono">
                {baseline.failed} of {baseline.total}
              </span>{" "}
              tests now fail (public{" "}
              <span className="font-mono">{baseline.publicFailed}</span>, hidden{" "}
              <span className="font-mono">{baseline.hiddenFailed}</span>). Locate and fix it,
              then run tests and resubmit.
            </p>
          ) : null}
        </div>
      </div>
      {debugging ? (
        <p className="pl-6 font-mono text-xs text-muted-foreground">
          Debug prompts: {debug.debugTurns} · Debug runs: {debug.debugRuns} ·{" "}
          {formatDurationSec(elapsed)} since injection
        </p>
      ) : null}
    </div>
  );
}
