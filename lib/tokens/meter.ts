import type { Pace, PerTurnStats, TokenStats, WarningThreshold } from "./ledger";
import { TECHNIQUE_KEYS } from "./types";

/** Pure formatting for the token meter, so the copy and the numbers are testable. */

export const METER_TICKS = [50, 75, 90] as const;
export const SPARKLINE_TURNS = 12;

export const int = (value: number): string => Math.round(value).toLocaleString("en-US");

export function formatCost(usd: number): string {
  if (usd === 0) return "$0.0000";
  return `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
}

/** "4,210 / 12,000 · 7,790 left · $0.0063" */
export function meterLine(stats: Pick<TokenStats, "used" | "budget" | "remaining" | "costUsd">): string {
  return `${int(stats.used)} / ${int(stats.budget)} · ${int(stats.remaining)} left · ${formatCost(stats.costUsd)}`;
}

/** The compact mirror in the session bar. */
export function compactLine(used: number, budget: number): string {
  return `${int(used)} / ${int(budget)}`;
}

export function savingsLine(
  stats: Pick<TokenStats, "savedNet" | "savingsPct" | "optimizerOverhead">,
): string {
  if (stats.savedNet <= 0) return "No savings yet — techniques apply from turn 2";
  const overhead = stats.optimizerOverhead > 0 ? ` · overhead ${int(stats.optimizerOverhead)}` : "";
  return `Saved ${int(stats.savedNet)} tokens (${Math.round(stats.savingsPct)}%)${overhead}`;
}

export type WarningTone = "neutral" | "amber" | "red";
export type BudgetWarning = { threshold: WarningThreshold; tone: WarningTone; text: string };

/** Average billable tokens per prompt so far, or null before the first turn. */
export function averagePerPrompt(stats: Pick<TokenStats, "used" | "perTurn">): number | null {
  return stats.perTurn.length === 0 ? null : stats.used / stats.perTurn.length;
}

export function budgetWarning(
  threshold: WarningThreshold,
  stats: Pick<TokenStats, "remaining" | "used" | "perTurn">,
): BudgetWarning {
  if (threshold === 50) {
    return {
      threshold,
      tone: "neutral",
      text: "Half of your token budget is used. Specific prompts with test names tend to need fewer turns.",
    };
  }
  if (threshold === 75) {
    const average = averagePerPrompt(stats);
    const prompts = average && average > 0 ? Math.floor(stats.remaining / average) : null;
    const tail =
      prompts === null
        ? ""
        : ` — roughly ${int(prompts)} ${prompts === 1 ? "prompt" : "prompts"} at your average`;
    return {
      threshold,
      tone: "amber",
      text: `75% used. About ${int(stats.remaining)} tokens remain${tail}.`,
    };
  }
  return {
    threshold,
    tone: "red",
    text: "90% used. Edit code manually where possible; one more large prompt may exhaust the budget.",
  };
}

export function paceLine(pace: Pace): string | null {
  if (!pace.willExhaust || pace.minutesUntilExhaust === null) return null;
  const remainingMin = Math.max(1, Math.round(pace.remainingSec / 60));
  return `At this pace the budget runs out in ~${pace.minutesUntilExhaust} min; ${remainingMin} min remain.`;
}

export type SparkRow = {
  turn: number;
  label: string;
  /** Prompt tokens actually sent. */
  prompt: number;
  completion: number;
  raw: number;
  tooltip: string;
};

/** The last 12 turns for the sparkline. Turn labels are 1-based. */
export function sparklineRows(perTurn: PerTurnStats[], limit = SPARKLINE_TURNS): SparkRow[] {
  return perTurn.slice(-limit).map((turn) => {
    const techniques = turn.techniques.length > 0 ? turn.techniques.join(", ") : "none";
    return {
      turn: turn.turnIndex + 1,
      label: `T${turn.turnIndex + 1}`,
      prompt: turn.sent,
      completion: turn.completion,
      raw: turn.raw,
      tooltip: `Turn ${turn.turnIndex + 1} · sent ${int(turn.sent)} · raw ${int(turn.raw)} · saved ${int(turn.saved)} · ${techniques}`,
    };
  });
}

/** Counts of techniques across turns, in the fixed technique order. */
export function techniqueChips(counts: Record<string, number> | undefined): string[] {
  if (!counts) return [];
  return TECHNIQUE_KEYS.filter((key) => (counts[key] ?? 0) > 0).map((key) => `${key} x${counts[key]}`);
}

/** "~148 tokens · est. request 1,320 (raw 2,870)" */
export function estimateLine(
  promptTokens: number | null,
  estimate: { request: number; raw: number } | null,
): string {
  const own = promptTokens === null ? "0 tokens" : `~${int(promptTokens)} tokens`;
  return estimate
    ? `${own} · est. request ${int(estimate.request)} (raw ${int(estimate.raw)})`
    : own;
}
