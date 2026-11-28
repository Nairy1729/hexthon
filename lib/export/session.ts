import type { ScoreOverride, ScorecardBreakdown } from "@/lib/db/schema";
import { bestRunByWeightedScore, preInjectionRuns } from "@/lib/scoring/testCases";
import type { ScoringInput } from "@/lib/scoring/types";
import { COMPONENT_KEYS, COMPONENT_LABELS } from "@/lib/scoring/types";

/** Every integrity event type the Summary sheet counts, in column order. */
export const INTEGRITY_TYPES = [
  "session_start",
  "tab_blur",
  "tab_focus",
  "paste",
  "run_tests",
  "autosave",
  "budget_warning",
  "tests_passed",
  "bug_injected",
  "debug_started",
  "debug_resolved",
  "resubmit",
  "submit",
  "time_expired",
  "provider_fallback",
  "scorecard_viewed",
  "gate_withheld",
] as const;

export type ExportComponent = {
  label: string;
  /** Score scaled to the challenge rubric weights. */
  score: number;
  max: number;
  /** Score on the default 40 / 10 / 30 / 20 scale. */
  raw: number;
  rawMax: number;
};

export type ExportPrompt = {
  turn: number;
  phase: string;
  prompt: string;
  responseLength: number;
  tokensSent: number;
  rawTokens: number;
  cachedTokens: number;
  savedTokens: number;
  techniques: string[];
  hintsShown: number;
  hintsAccepted: number;
};

export type ExportRun = {
  run: number;
  phase: string;
  passed: number;
  total: number;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  weightedScore: number;
  durationMs: number;
  baseline: boolean;
};

export type ExportLedgerRow = {
  /** 1-based prompt turn this row belongs to, or null for a grade or summarize call. */
  turn: number | null;
  requestType: string;
  rawTokens: number;
  promptTokens: number;
  completionTokens: number;
  actualTokens: number;
  cachedTokens: number;
  savedTokens: number;
  techniques: string[];
  billable: boolean;
  costUsd: number;
};

export type ExportEvent = {
  type: string;
  at: Date;
  metadata: Record<string, unknown>;
};

export type ExportCriterion = {
  component: string;
  criterion: string;
  points: number;
  max: number;
  evidence: string;
};

/** One session as the workbook needs it. Built from a ScoringInput and its scorecard; no DB access here. */
export type ExportSession = {
  sessionId: string;
  candidateName: string;
  candidateEmail: string;
  challenge: string;
  language: string;
  phase: string;
  startedAt: Date | null;
  submittedAt: Date | null;
  timeUsedSec: number;
  /** Null until a scorecard completes. */
  total: number | null;
  totalOverridden: number | null;
  components: ExportComponent[];
  graderMode: string | null;
  tokensUsed: number;
  tokenBudget: number;
  netSaved: number | null;
  /** 0 to 100. */
  savingsPct: number | null;
  costUsd: number | null;
  promptCount: number;
  runCount: number;
  bestRun: string;
  defectFixed: boolean | null;
  integrityCounts: Record<string, number>;
  evaluatorNote: string;
  criteria: ExportCriterion[];
  prompts: ExportPrompt[];
  runs: ExportRun[];
  ledger: ExportLedgerRow[];
  events: ExportEvent[];
};

export type ExportExtras = {
  candidateEmail: string;
  evaluatorNote: string | null;
  overrides: ScoreOverride[];
  totalOverridden: number | null;
};

/** Maps what scoring read, plus the computed scorecard, to the shape the workbook writes. */
export function toExportSession(
  input: ScoringInput,
  breakdown: ScorecardBreakdown | null,
  extras: ExportExtras,
): ExportSession {
  const { session, challenge } = input;
  const turnNumber = new Map(input.turns.map((turn) => [turn.id, turn.turnIndex + 1]));
  const ledgerByTurn = new Map(
    input.ledger
      .filter((row) => row.promptTurnId && row.requestType !== "grade" && row.requestType !== "summarize")
      .map((row) => [row.promptTurnId as string, row]),
  );

  const candidateRuns = input.runs.filter((run) => !run.isInjectionBaseline);
  const best = bestRunByWeightedScore(preInjectionRuns(input.runs));
  const counts: Record<string, number> = {};
  for (const event of input.integrityEvents) counts[event.type] = (counts[event.type] ?? 0) + 1;

  const components: ExportComponent[] = breakdown
    ? COMPONENT_KEYS.flatMap((key) => {
        const scaled = breakdown.components.find((component) => component.key === key);
        const raw = breakdown.meta.rawScores[key];
        if (!scaled || !raw) return [];
        return [{ label: COMPONENT_LABELS[key], score: scaled.score, max: scaled.max, raw: raw.score, rawMax: raw.max }];
      })
    : [];

  const hadDefect = input.injectedTemplate !== null || input.runs.some((run) => run.isInjectionBaseline);
  const tokens = breakdown?.tokenEfficiency ?? null;

  return {
    sessionId: session.id,
    candidateName: session.candidateName,
    candidateEmail: extras.candidateEmail,
    challenge: challenge.title,
    language: session.language,
    phase: session.phase,
    startedAt: session.startedAt,
    submittedAt: session.submittedAt,
    timeUsedSec: session.timeUsedSec,
    total: breakdown ? breakdown.total : null,
    totalOverridden: extras.totalOverridden,
    components,
    graderMode: breakdown?.meta.graderMode ?? null,
    tokensUsed: session.tokensUsed,
    tokenBudget: session.tokenBudget,
    netSaved: tokens?.saved ?? null,
    savingsPct: tokens?.savingsPct ?? null,
    costUsd: tokens?.costUsd ?? null,
    promptCount: input.turns.length,
    runCount: candidateRuns.length,
    bestRun: best ? `${best.passedCount}/${best.totalCount} (run ${best.runNumber})` : "none",
    defectFixed: hadDefect ? session.debugResolvedAt !== null : null,
    integrityCounts: counts,
    evaluatorNote: extras.evaluatorNote ?? "",
    criteria: breakdown
      ? breakdown.components.flatMap((component) =>
          component.criteria.map((criterion) => ({
            component: COMPONENT_LABELS[component.key],
            criterion: criterion.label,
            points: criterion.points,
            max: criterion.max,
            evidence: criterion.evidence,
          })),
        )
      : [],
    prompts: input.turns.map((turn) => {
      const row = ledgerByTurn.get(turn.id);
      const hints = turn.hintsShown ?? [];
      return {
        turn: turn.turnIndex + 1,
        phase: turn.phase,
        prompt: turn.prompt,
        responseLength: turn.responseText.length,
        tokensSent: row?.promptTokens ?? turn.promptTokens,
        rawTokens: row?.rawTokensEstimated ?? turn.promptTokens,
        cachedTokens: row?.cachedTokens ?? 0,
        savedTokens: row?.savedTokens ?? 0,
        techniques: row?.techniques ?? [],
        hintsShown: hints.length,
        hintsAccepted: hints.filter((hint) => hint.accepted).length,
      };
    }),
    runs: input.runs.map((run) => {
      const publicResults = run.results.filter((result) => result.visibility === "public");
      const hiddenResults = run.results.filter((result) => result.visibility === "hidden");
      return {
        run: run.runNumber,
        phase: run.phase,
        passed: run.passedCount,
        total: run.totalCount,
        publicPassed: run.publicPassed,
        publicTotal: publicResults.length,
        hiddenPassed: run.hiddenPassed,
        hiddenTotal: hiddenResults.length,
        weightedScore: run.weightedScore,
        durationMs: run.durationMs,
        baseline: run.isInjectionBaseline,
      };
    }),
    ledger: input.ledger.map((row) => ({
      turn: row.promptTurnId ? (turnNumber.get(row.promptTurnId) ?? null) : null,
      requestType: row.requestType,
      rawTokens: row.rawTokensEstimated ?? 0,
      promptTokens: row.promptTokens,
      completionTokens: row.completionTokens,
      actualTokens: row.actualTokens,
      cachedTokens: row.cachedTokens ?? 0,
      savedTokens: row.savedTokens,
      techniques: row.techniques ?? [],
      billable: row.billableToCandidate,
      costUsd: row.estimatedCostUsd,
    })),
    events: input.integrityEvents.map((event) => ({ type: event.type, at: event.createdAt, metadata: event.metadata })),
  };
}
