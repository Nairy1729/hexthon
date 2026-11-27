import type { Phase } from "./engine";

export type RunBrief = {
  id: string;
  /** 1-based, oldest first. */
  runNumber: number;
  status: "queued" | "running" | "completed" | "failed" | "timed_out";
  passedCount: number;
  totalCount: number;
  durationMs: number;
  createdAt: string;
};

/** The run with the most passed tests. The latest run wins ties. */
export function pickBestRun(runs: RunBrief[]): RunBrief | null {
  let best: RunBrief | null = null;
  for (const run of runs) {
    if (run.status === "queued" || run.status === "running") continue;
    if (
      best === null ||
      run.passedCount > best.passedCount ||
      (run.passedCount === best.passedCount &&
        new Date(run.createdAt).getTime() >= new Date(best.createdAt).getTime())
    ) {
      best = run;
    }
  }
  return best;
}

/**
 * Seconds from the start to the end of the session. A submitted session ends
 * at `submittedAt`. An active or expired one ends at now, capped at the
 * deadline, so an expired session reports its full time limit.
 */
export function computeTimeUsedSec(input: {
  phase: Phase;
  startedAt: Date | null;
  submittedAt: Date | null;
  deadlineAt: Date | null;
  now: Date;
}): number {
  const { startedAt } = input;
  if (!startedAt) return 0;
  let end = input.now.getTime();
  if (input.phase === "submitted" && input.submittedAt) {
    end = input.submittedAt.getTime();
  } else if (input.deadlineAt) {
    end = Math.min(end, input.deadlineAt.getTime());
  }
  return Math.max(0, Math.floor((end - startedAt.getTime()) / 1000));
}

/** `mm:ss`, or `h:mm:ss` from one hour. */
export function formatDurationSec(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}
