export type RunTone = "pass" | "partial" | "fail";

type RunLike = {
  status: "queued" | "running" | "completed" | "failed" | "timed_out";
  passedCount: number;
  totalCount: number;
};

/** Emerald when every test passes, red for 0 passed or a program failure, else amber. */
export function runTone(run: RunLike): RunTone {
  if (run.status === "failed" || run.passedCount === 0) return "fail";
  if (run.passedCount === run.totalCount) return "pass";
  return "partial";
}

export function formatDuration(ms: number): string {
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}

/** `6 / 8 passed · public 3/3 · hidden 3/5 · 412 ms` */
export function formatRunSummary(
  run: RunLike & {
    publicPassed: number;
    publicTotal: number;
    hiddenPassed: number;
    hiddenTotal: number;
    durationMs: number;
  },
): string {
  return [
    `${run.passedCount} / ${run.totalCount} passed`,
    `public ${run.publicPassed}/${run.publicTotal}`,
    `hidden ${run.hiddenPassed}/${run.hiddenTotal}`,
    formatDuration(run.durationMs),
  ].join(" · ");
}

export function formatRelativeTime(iso: string, nowMs: number): string {
  const seconds = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds} sec ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** `Run 3 · 6/8 · 2 min ago` */
export function formatRunOption(
  run: RunLike & { runNumber: number; createdAt: string },
  nowMs: number,
): string {
  return `Run ${run.runNumber} · ${run.passedCount}/${run.totalCount} · ${formatRelativeTime(run.createdAt, nowMs)}`;
}

export function countLines(text: string): number {
  const trimmed = text.replace(/\r?\n$/, "");
  return trimmed === "" ? 0 : trimmed.split(/\r?\n/).length;
}

/** Output lines other than the harness result marker. */
export function visibleStdout(stdout: string): string {
  return stdout
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("__VERDICT_RESULT__"))
    .join("\n")
    .replace(/\n+$/, "");
}
