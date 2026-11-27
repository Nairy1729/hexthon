import type { Phase } from "@/lib/session/engine";

export type ScoreStatus = "none" | "pending" | "completed" | "failed";

export type ComponentValues = {
  promptQuality: number;
  promptImprovement: number;
  testCases: number;
  debugTestCases: number;
};

/** One session as the evaluator dashboard shows it. */
export type DashboardRow = {
  sessionId: string;
  candidateName: string;
  candidateEmail: string;
  isSynthetic: boolean;
  challengeId: string;
  challengeTitle: string;
  language: "python" | "javascript";
  phase: Phase;
  startedAt: string | null;
  submittedAt: string | null;
  scoreStatus: ScoreStatus;
  /** The computed total. Null until a scorecard completes. */
  total: number | null;
  /** The total with evaluator overrides applied. Null when there are none. */
  totalOverridden: number | null;
  /** Component scores with overrides applied. Null until scored. */
  components: ComponentValues | null;
  /** Which components carry an override. */
  overriddenComponents: ReadonlyArray<keyof ComponentValues>;
  /** Test Cases raw score plus Debug Test Cases raw score, 0 to 50. Null until scored. */
  correctness: number | null;
  tokensUsed: number;
  tokenBudget: number;
  /** Net prompt-side savings, 0 to 100. Null until scored. */
  savingsPct: number | null;
  promptCount: number;
  /** Null when no defect was injected. */
  defectFixed: boolean | null;
  integrity: Record<string, number>;
};

export type DashboardData = {
  rows: DashboardRow[];
  challenges: Array<{ id: string; title: string }>;
};

/** The total to show: the overridden one when present. */
export function effectiveTotal(row: Pick<DashboardRow, "total" | "totalOverridden">): number | null {
  return row.totalOverridden ?? row.total;
}

/** Closed sessions have no more activity; only these can be scored. */
export function isClosed(phase: Phase): boolean {
  return phase === "submitted" || phase === "expired";
}
