import type {
  ExecutionResult,
  GraderMode,
  JsonValue,
  ScoreOverride,
  ScorecardBreakdown,
  TokenEfficiency,
} from "@/lib/db/schema";
import { buildHistory, type HistoryEntry } from "@/lib/session/history";
import type { Phase } from "@/lib/session/engine";
import { buildRedactionContext, redactBreakdown } from "./redact";
import { bestRunByWeightedScore, preInjectionRuns } from "./testCases";
import type { Language, PhaseReached, ScoringInput, ScoringRun } from "./types";

export type Audience = "evaluator" | "candidate";
export type ScorecardStatus = "pending" | "completed" | "failed";

/** A scorecards row as the service reads it. */
export type ScorecardRecord = {
  id: string;
  sessionId: string;
  status: ScorecardStatus;
  total: number;
  promptQuality: number;
  promptImprovement: number;
  testCases: number;
  debugTestCases: number;
  breakdown: ScorecardBreakdown;
  tokenEfficiency: TokenEfficiency;
  graderMode: GraderMode | null;
  computedAt: Date | null;
  error: string | null;
  version: number;
  evaluatorNote: string | null;
  /** Evaluator overrides, applied on top of the computed breakdown. */
  overrides: ScoreOverride[];
  totalOverridden: number | null;
};

/** The scorecard as an API or page may carry it: JSON-safe, redacted for a candidate. */
export type ScorecardDto = {
  status: ScorecardStatus;
  total: number;
  breakdown: ScorecardBreakdown;
  tokenEfficiency: TokenEfficiency;
  graderMode: GraderMode | null;
  computedAt: string | null;
  error: string | null;
  version: number;
  /** Always empty for a candidate: they see the computed score. */
  overrides: ScoreOverride[];
  totalOverridden: number | null;
};

/** The per-turn context breakdown is an evaluator-only detail. */
export function tokenEfficiencyFor(
  tokens: TokenEfficiency,
  audience: Audience,
): TokenEfficiency {
  if (audience === "evaluator" || !tokens.perTurn) return tokens;
  return {
    ...tokens,
    perTurn: tokens.perTurn.map((turn) => {
      const stripped = { ...turn };
      delete stripped.breakdown;
      return stripped;
    }),
  };
}

/** `null` when no scorecard row exists yet. */
export function toScorecardDto(
  record: ScorecardRecord,
  audience: Audience,
  context: Parameters<typeof redactBreakdown>[1] | null,
): ScorecardDto {
  // A candidate's copy is redacted and carries no integrity counts.
  const breakdown: ScorecardBreakdown =
    audience === "candidate"
      ? {
          ...(context ? redactBreakdown(record.breakdown, context) : record.breakdown),
          meta: { ...record.breakdown.meta, integrityCounts: {} },
        }
      : record.breakdown;
  return {
    status: record.status,
    total: record.total,
    breakdown,
    tokenEfficiency: tokenEfficiencyFor(record.tokenEfficiency, audience),
    graderMode: record.graderMode,
    computedAt: record.computedAt?.toISOString() ?? null,
    error: record.status === "failed" ? record.error : null,
    version: record.version,
    overrides: audience === "candidate" ? [] : record.overrides,
    totalOverridden: audience === "candidate" ? null : record.totalOverridden,
  };
}

export type ScorecardHeader = {
  candidateName: string;
  challengeTitle: string;
  difficulty: "easy" | "medium" | "hard";
  language: Language;
  phase: Phase;
  phaseReached: PhaseReached;
  /** `submitted`, `expired`, or `active` for a session that is still open. */
  closedAs: "submitted" | "expired" | "active";
  timeUsedSec: number;
  submittedAt: string | null;
};

export type HiddenTestRow = {
  name: string;
  weight: number;
  status: ExecutionResult["status"];
  passed: boolean;
  expected: JsonValue;
  actual: JsonValue;
  stderr: string;
};

export type HiddenDetails = {
  label: string;
  runNumber: number;
  passedCount: number;
  totalCount: number;
  rows: HiddenTestRow[];
};

export type DefectDetails = {
  title: string;
  key: string;
  description: string;
  keywords: string[];
  preInjectionCode: string;
  mutatedCode: string;
  baselineFailed: number;
  baselineTotal: number;
};

export type IntegrityRow = {
  id: string;
  type: string;
  at: string;
  offsetSec: number;
  summary: string;
};

export type TranscriptTurn = {
  id: string;
  turnIndex: number;
  phase: Phase;
  prompt: string;
  responseText: string;
  tokens: number;
};

export type EvaluatorSections = {
  defect: DefectDetails | null;
  /** The best pre-injection run, then the final debug run when there is one. */
  hiddenDetails: HiddenDetails[];
  integrity: { counts: Record<string, number>; events: IntegrityRow[] };
  transcript: TranscriptTurn[];
  note: string | null;
};

export type ScorecardView = {
  audience: Audience;
  sessionId: string;
  header: ScorecardHeader;
  scorecard: ScorecardDto;
  /** Newest first, without code. */
  timeline: HistoryEntry[];
  /** When the defect was injected (the baseline run), if it was. */
  injectedAt: string | null;
  /** Present for evaluators only. */
  evaluator?: EvaluatorSections;
};

function summarizeMetadata(metadata: Record<string, JsonValue>): string {
  const parts = Object.entries(metadata).map(([key, value]) => {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return `${key}=${text.length > 40 ? `${text.slice(0, 40)}…` : text}`;
  });
  const joined = parts.join(", ");
  return joined.length > 140 ? `${joined.slice(0, 140)}…` : joined;
}

function hiddenDetailsFor(label: string, run: ScoringRun): HiddenDetails {
  return {
    label,
    runNumber: run.runNumber,
    passedCount: run.passedCount,
    totalCount: run.totalCount,
    rows: run.results
      .filter((result) => result.visibility === "hidden")
      .map((result) => ({
        name: result.name,
        weight: result.weight,
        status: result.status,
        passed: result.passed,
        expected: result.expected,
        actual: result.actual,
        stderr: result.stderr,
      })),
  };
}

/** Prompts, finished runs, and phase changes for the scorecard timeline. Never carries code. */
export function buildTimeline(input: ScoringInput): HistoryEntry[] {
  const entries = buildHistory({
    startedAt: input.session.startedAt,
    turns: input.turns.map((turn) => ({
      id: turn.id,
      turnIndex: turn.turnIndex,
      prompt: turn.prompt,
      codeSnapshot: "",
      promptTokens: turn.promptTokens,
      completionTokens: turn.completionTokens,
      createdAt: turn.createdAt,
    })),
    runs: input.runs.map((run) => ({
      id: run.id,
      status: run.status,
      passedCount: run.passedCount,
      totalCount: run.totalCount,
      durationMs: run.durationMs,
      code: "",
      isInjectionBaseline: run.isInjectionBaseline,
      createdAt: run.createdAt,
    })),
    events: input.integrityEvents.map((event) => ({
      id: event.id,
      type: event.type,
      createdAt: event.createdAt,
    })),
    lock: null,
  });
  return entries;
}

function closedAs(phase: Phase): ScorecardHeader["closedAs"] {
  if (phase === "submitted") return "submitted";
  if (phase === "expired") return "expired";
  return "active";
}

/**
 * Builds what the scorecard page renders. A candidate's copy has every
 * evidence string redacted and none of the evaluator-only sections; an
 * evaluator's copy adds the defect, hidden test details, the integrity log,
 * the full transcript, and the note.
 */
export function buildScorecardView(options: {
  input: ScoringInput;
  record: ScorecardRecord;
  audience: Audience;
}): ScorecardView {
  const { input, record, audience } = options;
  const { session, challenge } = input;
  const baseline = input.runs.find((run) => run.isInjectionBaseline) ?? null;
  const context = buildRedactionContext(input);

  const view: ScorecardView = {
    audience,
    sessionId: session.id,
    header: {
      candidateName: session.candidateName,
      challengeTitle: challenge.title,
      difficulty: challenge.difficulty,
      language: session.language,
      phase: session.phase,
      phaseReached: record.breakdown.meta.phaseReached,
      closedAs: closedAs(session.phase),
      timeUsedSec: session.timeUsedSec,
      submittedAt: session.submittedAt?.toISOString() ?? null,
    },
    scorecard: toScorecardDto(record, audience, context),
    timeline: buildTimeline(input),
    injectedAt: baseline?.createdAt.toISOString() ?? null,
  };
  if (audience === "candidate") return view;

  const bestBefore = bestRunByWeightedScore(preInjectionRuns(input.runs));
  const debugRuns = input.runs.filter(
    (run) => run.phase === "debugging" && !run.isInjectionBaseline && run.results.length > 0,
  );
  const finalDebug = debugRuns[debugRuns.length - 1] ?? null;
  const hiddenDetails: HiddenDetails[] = [];
  if (bestBefore) {
    hiddenDetails.push(hiddenDetailsFor(`Best run before the defect (run ${bestBefore.runNumber})`, bestBefore));
  }
  if (finalDebug) {
    hiddenDetails.push(hiddenDetailsFor(`Final debug run (run ${finalDebug.runNumber})`, finalDebug));
  }

  view.evaluator = {
    defect:
      input.injectedTemplate && baseline && session.preInjectionCode !== null
        ? {
            title: input.injectedTemplate.title,
            key: input.injectedTemplate.key,
            description: input.injectedTemplate.description,
            keywords: input.injectedTemplate.localizationKeywords,
            preInjectionCode: session.preInjectionCode,
            mutatedCode: baseline.code,
            baselineFailed: baseline.totalCount - baseline.passedCount,
            baselineTotal: baseline.totalCount,
          }
        : null,
    hiddenDetails,
    integrity: {
      counts: record.breakdown.meta.integrityCounts,
      events: input.integrityEvents
        .filter((event) => event.type !== "autosave")
        .map((event) => ({
          id: event.id,
          type: event.type,
          at: event.createdAt.toISOString(),
          offsetSec: session.startedAt
            ? Math.max(0, Math.floor((event.createdAt.getTime() - session.startedAt.getTime()) / 1000))
            : 0,
          summary: summarizeMetadata(event.metadata),
        })),
    },
    transcript: input.turns.map((turn) => ({
      id: turn.id,
      turnIndex: turn.turnIndex,
      phase: turn.phase,
      prompt: turn.prompt,
      responseText: turn.responseText,
      tokens: turn.promptTokens + turn.completionTokens,
    })),
    note: record.evaluatorNote,
  };
  return view;
}
