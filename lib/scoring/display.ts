import type { PhaseReached, TokenBadge } from "./types";

export type Tone = "pass" | "warn" | "fail";

/** Emerald from 75%, amber from 50%, red below. Status only, never decoration. */
export function toneForPercent(percent: number): Tone {
  if (percent >= 75) return "pass";
  if (percent >= 50) return "warn";
  return "fail";
}

export function percentOf(score: number, max: number): number {
  return max > 0 ? Math.round((score / max) * 100) : 0;
}

export const TONE_BAR: Record<Tone, string> = {
  pass: "bg-emerald-600",
  warn: "bg-amber-600",
  fail: "bg-red-600",
};

export const TONE_STROKE: Record<Tone, string> = {
  pass: "stroke-emerald-600",
  warn: "stroke-amber-600",
  fail: "stroke-red-600",
};

export const PHASE_REACHED_LABEL: Record<PhaseReached, string> = {
  generating: "Generating",
  tests_passing: "Tests passing",
  bug_injected: "Defect injected",
  debugging: "Debugging",
};

export const TOKEN_BADGE_LABEL: Record<TokenBadge, string> = {
  lean: "Lean",
  balanced: "Balanced",
  heavy: "Heavy",
};

/** `$0.0021`, with enough digits that a small grading or generation cost does not read as zero. */
export function formatUsd(value: number): string {
  if (value === 0) return "$0.00";
  return value < 0.01 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`;
}

/** `UTC` timestamp as `2026-03-02 09:08 UTC`, so server and client render the same string. */
export function formatUtc(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}