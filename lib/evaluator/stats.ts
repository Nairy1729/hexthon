import { effectiveTotal, type ComponentValues, type DashboardRow } from "./types";

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return value ?? null;
}

export type DashboardTiles = {
  sessions: number;
  scored: number;
  averageTotal: number | null;
  medianTotal: number | null;
  medianTokens: number | null;
  averageSavingsPct: number | null;
  /** Share of sessions with an injected defect that fixed it, 0 to 100. Null when none had one. */
  defectFixedRate: number | null;
  defectSessions: number;
};

const scoredRows = (rows: readonly DashboardRow[]) => rows.filter((row) => row.scoreStatus === "completed");

export function computeTiles(rows: readonly DashboardRow[]): DashboardTiles {
  const scored = scoredRows(rows);
  const totals = scored.flatMap((row) => {
    const total = effectiveTotal(row);
    return total === null ? [] : [total];
  });
  const savings = scored.flatMap((row) => (row.savingsPct === null ? [] : [row.savingsPct]));
  const withDefect = rows.filter((row) => row.defectFixed !== null);
  const fixed = withDefect.filter((row) => row.defectFixed === true).length;
  return {
    sessions: rows.length,
    scored: scored.length,
    averageTotal: mean(totals),
    medianTotal: median(totals),
    medianTokens: median(rows.map((row) => row.tokensUsed)),
    averageSavingsPct: mean(savings),
    defectFixedRate: withDefect.length === 0 ? null : (fixed / withDefect.length) * 100,
    defectSessions: withDefect.length,
  };
}

export type ScatterPoint = {
  sessionId: string;
  candidate: string;
  challenge: string;
  /** Tokens used as a percentage of the budget. */
  x: number;
  /** Test Cases raw plus Debug Test Cases raw, 0 to 50. */
  y: number;
  /** Prompt count, which sizes the dot. */
  z: number;
  total: number;
  tokensUsed: number;
  savingsPct: number | null;
};

export type ScatterData = {
  points: ScatterPoint[];
  medianX: number | null;
  medianY: number | null;
};

export function computeScatter(rows: readonly DashboardRow[]): ScatterData {
  const points = scoredRows(rows).flatMap((row): ScatterPoint[] => {
    const total = effectiveTotal(row);
    if (row.correctness === null || total === null || row.tokenBudget <= 0) return [];
    return [
      {
        sessionId: row.sessionId,
        candidate: row.candidateName,
        challenge: row.challengeTitle,
        x: Math.round((row.tokensUsed / row.tokenBudget) * 1000) / 10,
        y: row.correctness,
        z: Math.max(1, row.promptCount),
        total,
        tokensUsed: row.tokensUsed,
        savingsPct: row.savingsPct,
      },
    ];
  });
  return { points, medianX: median(points.map((point) => point.x)), medianY: median(points.map((point) => point.y)) };
}

export type ChallengeAverages = { challenge: string; sessions: number } & ComponentValues;

export function computeChallengeAverages(rows: readonly DashboardRow[]): ChallengeAverages[] {
  const byChallenge = new Map<string, DashboardRow[]>();
  for (const row of scoredRows(rows)) {
    if (!row.components) continue;
    byChallenge.set(row.challengeTitle, [...(byChallenge.get(row.challengeTitle) ?? []), row]);
  }
  const average = (list: DashboardRow[], key: keyof ComponentValues) =>
    Math.round((mean(list.map((row) => row.components?.[key] ?? 0)) ?? 0) * 10) / 10;
  return [...byChallenge.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([challenge, list]) => ({
      challenge,
      sessions: list.length,
      promptQuality: average(list, "promptQuality"),
      promptImprovement: average(list, "promptImprovement"),
      testCases: average(list, "testCases"),
      debugTestCases: average(list, "debugTestCases"),
    }));
}

/** Integrity flags turn amber at 5 tab blurs or 3 pastes. */
export function integrityIsFlagged(integrity: Record<string, number>): boolean {
  return (integrity.tab_blur ?? 0) >= 5 || (integrity.paste ?? 0) >= 3;
}

export function integrityTotal(integrity: Record<string, number>): number {
  return (integrity.tab_blur ?? 0) + (integrity.paste ?? 0);
}

/** Total colour band: 80 and up emerald, 50 to 79 amber, below 50 red. */
export function totalBand(total: number): "pass" | "warn" | "fail" {
  if (total >= 80) return "pass";
  if (total >= 50) return "warn";
  return "fail";
}
