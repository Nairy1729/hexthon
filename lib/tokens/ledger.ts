import { computeLedgerTokens } from "./savings";
import type { ContextBreakdown, TechniqueFlags } from "./types";

/**
 * Pure ledger arithmetic. Savings are ALWAYS prompt-side:
 *   actualTokens = promptTokens + completionTokens
 *   savedTokens  = max(0, rawTokensEstimated - promptTokens)
 * `cachedTokens` is already inside `promptTokens`: it is reported separately
 * and priced at the cached rate, never added to the savings.
 * Summarize rows are non-billable optimizer overhead, subtracted from savings.
 */

export type GenerateLedgerInput = {
  sessionId: string;
  promptTurnId: string;
  requestType: "generate" | "debug";
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  estimatedCostUsd: number;
  rawTokensEstimated: number;
  techniques: string[];
  techniqueFlags: TechniqueFlags;
  contextBreakdown: ContextBreakdown;
  rawBreakdown: ContextBreakdown;
};

export function buildGenerateLedgerValues(input: GenerateLedgerInput) {
  const { actualTokens, savedTokens } = computeLedgerTokens({
    rawTokensEstimated: input.rawTokensEstimated,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
  });
  return {
    sessionId: input.sessionId,
    promptTurnId: input.promptTurnId,
    requestType: input.requestType,
    provider: input.provider,
    model: input.model,
    rawTokensEstimated: input.rawTokensEstimated,
    actualTokens,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    cachedTokens: Math.min(Math.max(0, input.cachedTokens), input.promptTokens),
    savedTokens,
    techniques: input.techniques,
    techniqueFlags: input.techniqueFlags,
    contextBreakdown: input.contextBreakdown,
    rawBreakdown: input.rawBreakdown,
    billableToCandidate: true,
    estimatedCostUsd: input.estimatedCostUsd.toFixed(6),
  };
}

type ProviderMetadataLike = Record<string, Record<string, unknown> | undefined> | undefined;

function asCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Cached prompt tokens as the provider reported them, from the first source
 * that reports a positive count: the SDK's normalized `cachedInputTokens` (or
 * `inputTokenDetails.cacheReadTokens`), then Google's
 * `usageMetadata.cachedContentTokenCount`, Anthropic's `cacheReadInputTokens`,
 * and OpenAI's `cachedPromptTokens`. 0 when none is reported. Never estimated.
 */
export function readCachedTokens(
  usage:
    | {
        cachedInputTokens?: number | undefined;
        inputTokenDetails?: { cacheReadTokens?: number | undefined } | undefined;
      }
    | undefined,
  providerMetadata: ProviderMetadataLike,
): number {
  const google = providerMetadata?.google?.usageMetadata as
    | { cachedContentTokenCount?: unknown }
    | undefined;
  const sources = [
    asCount(usage?.cachedInputTokens),
    asCount(usage?.inputTokenDetails?.cacheReadTokens),
    asCount(google?.cachedContentTokenCount),
    asCount(providerMetadata?.anthropic?.cacheReadInputTokens),
    asCount(providerMetadata?.openai?.cachedPromptTokens),
  ];
  return sources.find((count) => count !== null && count > 0) ?? 0;
}

export type StatsLedgerRow = {
  turnIndex: number | null;
  requestType: string;
  billable: boolean;
  rawTokensEstimated: number;
  promptTokens: number;
  completionTokens: number;
  actualTokens: number;
  cachedTokens: number;
  savedTokens: number;
  techniques: string[];
  costUsd: number;
};

export type StatsSession = {
  tokenBudget: number;
  startedAt: Date | null;
  deadlineAt: Date | null;
  budgetWarningsSent: number[];
};

export type PerTurnStats = {
  turnIndex: number;
  raw: number;
  sent: number;
  cached: number;
  completion: number;
  techniques: string[];
  saved: number;
};

export type Pace = {
  elapsedSec: number;
  remainingSec: number;
  tokensPerMin: number;
  projectedUsedAtDeadline: number;
  willExhaust: boolean;
  minutesUntilExhaust: number | null;
};

export type TokenStats = {
  budget: number;
  used: number;
  remaining: number;
  /** 0 to 100 (may exceed 100 if the last request overshot). */
  pct: number;
  promptSide: number;
  completionSide: number;
  cached: number;
  savedGross: number;
  optimizerOverhead: number;
  savedNet: number;
  /** Net savings as a share of what the naive request would have cost, 0 to 100. */
  savingsPct: number;
  costUsd: number;
  perTurn: PerTurnStats[];
  pace: Pace;
  warningsSent: number[];
};

/** Needs this many billable turns and this many seconds before a pace is meaningful. */
export const PACE_MIN_TURNS = 2;
export const PACE_MIN_ELAPSED_SEC = 120;

export function computePace(input: {
  used: number;
  budget: number;
  turns: number;
  startedAt: Date | null;
  deadlineAt: Date | null;
  now: Date;
}): Pace {
  const elapsedSec = input.startedAt
    ? Math.max(0, Math.floor((input.now.getTime() - input.startedAt.getTime()) / 1000))
    : 0;
  const remainingSec = input.deadlineAt
    ? Math.max(0, Math.floor((input.deadlineAt.getTime() - input.now.getTime()) / 1000))
    : 0;
  const measurable =
    input.turns >= PACE_MIN_TURNS && elapsedSec >= PACE_MIN_ELAPSED_SEC && input.used > 0;
  const tokensPerMin = measurable ? input.used / (elapsedSec / 60) : 0;
  const projected = Math.round(input.used + (tokensPerMin * remainingSec) / 60);
  const willExhaust = measurable && remainingSec > 0 && projected > input.budget;
  const left = Math.max(0, input.budget - input.used);
  return {
    elapsedSec,
    remainingSec,
    tokensPerMin: Math.round(tokensPerMin * 10) / 10,
    projectedUsedAtDeadline: projected,
    willExhaust,
    minutesUntilExhaust: willExhaust && tokensPerMin > 0 ? Math.max(1, Math.round(left / tokensPerMin)) : null,
  };
}

export function computeTokenStats(
  rows: StatsLedgerRow[],
  session: StatsSession,
  now: Date,
): TokenStats {
  const billable = rows.filter((row) => row.billable);
  const sum = (list: StatsLedgerRow[], pick: (row: StatsLedgerRow) => number) =>
    list.reduce((total, row) => total + pick(row), 0);

  const used = sum(billable, (row) => row.actualTokens);
  const promptSide = sum(billable, (row) => row.promptTokens);
  const completionSide = sum(billable, (row) => row.completionTokens);
  const savedGross = sum(billable, (row) => row.savedTokens);
  const optimizerOverhead = sum(
    rows.filter((row) => row.requestType === "summarize"),
    (row) => row.actualTokens,
  );
  const savedNet = savedGross - optimizerOverhead;
  const denominator = promptSide + savedNet;

  const perTurn = billable
    .filter((row): row is StatsLedgerRow & { turnIndex: number } => row.turnIndex !== null)
    .sort((a, b) => a.turnIndex - b.turnIndex)
    .map((row) => ({
      turnIndex: row.turnIndex,
      raw: row.rawTokensEstimated,
      sent: row.promptTokens,
      cached: row.cachedTokens,
      completion: row.completionTokens,
      techniques: row.techniques,
      saved: row.savedTokens,
    }));

  const budget = session.tokenBudget;
  return {
    budget,
    used,
    remaining: Math.max(0, budget - used),
    pct: budget > 0 ? Math.round((used / budget) * 1000) / 10 : 0,
    promptSide,
    completionSide,
    cached: sum(billable, (row) => row.cachedTokens),
    savedGross,
    optimizerOverhead,
    savedNet,
    savingsPct: savedNet > 0 && denominator > 0 ? Math.round((savedNet / denominator) * 1000) / 10 : 0,
    costUsd: Math.round(sum(billable, (row) => row.costUsd) * 1e6) / 1e6,
    perTurn,
    pace: computePace({
      used,
      budget,
      turns: perTurn.length,
      startedAt: session.startedAt,
      deadlineAt: session.deadlineAt,
      now,
    }),
    warningsSent: [...session.budgetWarningsSent].sort((a, b) => a - b),
  };
}

export const WARNING_THRESHOLDS = [50, 75, 90] as const;
export type WarningThreshold = (typeof WARNING_THRESHOLDS)[number];

/** Thresholds crossed by `pct` that have not been shown yet, lowest first. */
export function pendingWarnings(pct: number, sent: number[]): WarningThreshold[] {
  return WARNING_THRESHOLDS.filter((threshold) => pct >= threshold && !sent.includes(threshold));
}
