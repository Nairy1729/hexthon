import type { ScoringInput, TokenBadge, TokenEfficiency } from "./types";
import type { TokenTurnStats } from "@/lib/db/schema";

export const LEAN_BELOW = 0.4;
export const BALANCED_BELOW = 0.75;

export function tokenBadge(used: number, budget: number): TokenBadge {
  const ratio = budget > 0 ? used / budget : 1;
  if (ratio < LEAN_BELOW) return "lean";
  return ratio < BALANCED_BELOW ? "balanced" : "heavy";
}

/**
 * Token analytics for the scorecard. Not part of the 100 points. Only billable
 * ledger rows count toward use: grading calls (`billableToCandidate = false`)
 * are excluded. Savings are prompt-side and net of the summarizer's overhead:
 *   savedNet   = sum(savedTokens, billable) - sum(actualTokens, summarize)
 *   savingsPct = savedNet / (prompt tokens sent + savedNet)
 * Cached tokens are reported separately and are not part of the savings.
 */
export function computeTokenEfficiency(input: ScoringInput): TokenEfficiency {
  const billable = input.ledger.filter((row) => row.billableToCandidate);
  const used = billable.reduce((sum, row) => sum + row.actualTokens, 0);
  const promptSide = billable.reduce((sum, row) => sum + row.promptTokens, 0);
  const savedGross = billable.reduce((sum, row) => sum + row.savedTokens, 0);
  const overhead = input.ledger
    .filter((row) => row.requestType === "summarize")
    .reduce((sum, row) => sum + row.actualTokens, 0);
  const savedNet = savedGross - overhead;
  const cached = billable.reduce((sum, row) => sum + (row.cachedTokens ?? 0), 0);
  const costUsd = billable.reduce((sum, row) => sum + row.estimatedCostUsd, 0);
  const turns = input.turns.length;
  const denominator = promptSide + savedNet;
  const budget = input.session.tokenBudget;

  const turnIndexById = new Map(input.turns.map((turn) => [turn.id, turn.turnIndex]));
  const perTurn: TokenTurnStats[] = [];
  const techniqueCounts: Record<string, number> = {};
  for (const row of billable) {
    for (const technique of row.techniques ?? []) {
      techniqueCounts[technique] = (techniqueCounts[technique] ?? 0) + 1;
    }
    const turnIndex = row.promptTurnId ? turnIndexById.get(row.promptTurnId) : undefined;
    if (turnIndex === undefined) continue;
    perTurn.push({
      turnIndex,
      raw: row.rawTokensEstimated ?? row.promptTokens + row.savedTokens,
      sent: row.promptTokens,
      cached: row.cachedTokens ?? 0,
      completion: row.completionTokens,
      saved: row.savedTokens,
      techniques: row.techniques ?? [],
      breakdown: {
        sent: row.contextBreakdown ?? null,
        raw: row.rawBreakdown ?? null,
      },
    });
  }
  perTurn.sort((a, b) => a.turnIndex - b.turnIndex);

  const hintsShown = input.turns.flatMap((turn) => turn.hintsShown ?? []);
  return {
    budget,
    used,
    saved: savedNet,
    savingsPct:
      savedNet > 0 && denominator > 0 ? Math.round((savedNet / denominator) * 1000) / 10 : 0,
    costUsd: Math.round(costUsd * 1_000_000) / 1_000_000,
    badge: tokenBadge(used, budget),
    turns,
    avgTokensPerTurn: turns === 0 ? 0 : Math.round(used / turns),
    savedGross,
    overhead,
    cached,
    perTurn,
    techniqueCounts,
    hints: {
      shown: hintsShown.length,
      accepted: hintsShown.filter((hint) => hint.accepted).length,
    },
  };
}
