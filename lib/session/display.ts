export type Tone = "neutral" | "amber" | "red";

export const COUNTDOWN_AMBER_MS = 5 * 60_000;
export const COUNTDOWN_RED_MS = 60_000;

/** mm:ss. Minutes are not capped at 59, so 125 minutes reads 125:00. */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function countdownTone(remainingMs: number): Tone {
  if (remainingMs < COUNTDOWN_RED_MS) return "red";
  if (remainingMs < COUNTDOWN_AMBER_MS) return "amber";
  return "neutral";
}

/** Neutral under 50%, amber from 50% to 89%, red from 90%. */
export function budgetTone(used: number, budget: number): Tone {
  if (budget <= 0) return "red";
  const ratio = used / budget;
  if (ratio >= 0.9) return "red";
  if (ratio >= 0.5) return "amber";
  return "neutral";
}

export function budgetPercent(used: number, budget: number): number {
  if (budget <= 0) return 100;
  return Math.min(100, Math.max(0, (used / budget) * 100));
}

export function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/** A pending autosave is flushed once this much time or less remains. */
export const FLUSH_LEAD_MS = 3000;

export function isFlushDue(remainingMs: number): boolean {
  return remainingMs <= FLUSH_LEAD_MS;
}
