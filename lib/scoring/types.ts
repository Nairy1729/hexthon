import type {
  ContextBreakdown,
  ExecutionResult,
  GraderMode,
  HintShown,
  JsonValue,
  PhaseReached,
  RubricWeights,
  ScoreComponent,
  ScoreComponentKey,
  ScoreCriterion,
  ScorecardBreakdown,
  ScorecardMeta,
  TokenBadge,
  TokenEfficiency,
} from "@/lib/db/schema";
import type { Phase } from "@/lib/session/engine";

export type {
  GraderMode,
  PhaseReached,
  RubricWeights,
  ScoreComponent,
  ScoreComponentKey,
  ScorecardBreakdown,
  ScorecardMeta,
  TokenBadge,
  TokenEfficiency,
};

/** One scored criterion. Points are integers. */
export type Criterion = ScoreCriterion;

export type Language = "python" | "javascript";

/** The default maximum of each component. A challenge's weights rescale these. */
export const DEFAULT_MAX: Record<ScoreComponentKey, number> = {
  prompt_quality: 40,
  prompt_improvement: 10,
  test_cases: 30,
  debug_test_cases: 20,
};

export const COMPONENT_KEYS: readonly ScoreComponentKey[] = [
  "prompt_quality",
  "prompt_improvement",
  "test_cases",
  "debug_test_cases",
];

export const COMPONENT_LABELS: Record<ScoreComponentKey, string> = {
  prompt_quality: "Prompt Quality",
  prompt_improvement: "Prompt Improvement",
  test_cases: "Test Cases",
  debug_test_cases: "Debug Test Cases",
};

export type ScoringSession = {
  id: string;
  candidateName: string;
  language: Language;
  phase: Phase;
  startedAt: Date | null;
  deadlineAt: Date | null;
  submittedAt: Date | null;
  debugStartedAt: Date | null;
  debugResolvedAt: Date | null;
  tokenBudget: number;
  tokensUsed: number;
  /** Seconds from start to submit, or to the deadline for an expired session. */
  timeUsedSec: number;
  /** The candidate's passing code before the defect. Evaluator-only. */
  preInjectionCode: string | null;
};

export type ScoringChallenge = {
  id: string;
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  statementMd: string;
  /** The entry function name per language. */
  functionSignature: { python: string; javascript: string };
  rubricWeights: RubricWeights;
  tokenBudget: number;
};

export type ScoringTestCase = {
  id: string;
  name: string;
  visibility: "public" | "hidden";
  weight: number;
  orderIndex: number;
};

export type ScoringTurn = {
  id: string;
  hintsShown?: HintShown[];
  turnIndex: number;
  phase: Phase;
  prompt: string;
  responseText: string;
  /** How the assistant answered. Null on turns stored before the gate. */
  assistantMode?: "clarify" | "partial" | "full" | null;
  promptTokens: number;
  completionTokens: number;
  createdAt: Date;
};

export type ScoringRun = {
  id: string;
  /** 1-based over every finished run, the baseline included, matching the history. */
  runNumber: number;
  phase: Phase;
  isInjectionBaseline: boolean;
  status: "queued" | "running" | "completed" | "failed" | "timed_out";
  /** The exact code that was run. */
  code: string;
  results: ExecutionResult[];
  passedCount: number;
  totalCount: number;
  publicPassed: number;
  hiddenPassed: number;
  /** Passed weight over total weight, 0 to 1. */
  weightedScore: number;
  durationMs: number;
  createdAt: Date;
};

export type ScoringTemplate = {
  key: string;
  title: string;
  description: string;
  localizationKeywords: string[];
};

export type ScoringEvent = {
  id: string;
  type: string;
  metadata: Record<string, JsonValue>;
  createdAt: Date;
};

export type ScoringLedgerRow = {
  promptTurnId?: string | null;
  rawTokensEstimated?: number;
  cachedTokens?: number;
  techniques?: string[];
  contextBreakdown?: ContextBreakdown | null;
  rawBreakdown?: ContextBreakdown | null;
  requestType: "generate" | "debug" | "grade" | "summarize";
  billableToCandidate: boolean;
  promptTokens: number;
  completionTokens: number;
  actualTokens: number;
  savedTokens: number;
  estimatedCostUsd: number;
};

/** Everything scoring reads. Built by `loadScoringInput`; the rest of the package never touches the DB. */
export type ScoringInput = {
  session: ScoringSession;
  challenge: ScoringChallenge;
  testCases: ScoringTestCase[];
  /** Ordered by turn index. */
  turns: ScoringTurn[];
  /** Ordered oldest first; the baseline run is flagged. */
  runs: ScoringRun[];
  /** Null when no defect was injected. */
  injectedTemplate: ScoringTemplate | null;
  integrityEvents: ScoringEvent[];
  ledger: ScoringLedgerRow[];
};

export const RUBRIC_DIMENSIONS = [
  "clarity",
  "completeness",
  "actionability",
  "contextEfficiency",
] as const;
export type RubricDimension = (typeof RUBRIC_DIMENSIONS)[number];

export type GraderUsage = {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
};

/** The LLM half of Prompt Quality: four 0-5 scores and a rationale for each. */
export type GraderResult = {
  mode: GraderMode;
  scores: Record<RubricDimension, number>;
  rationale: Record<RubricDimension, string>;
  /** Present when a model was called; the service records it as a `grade` ledger row. */
  usage: GraderUsage | null;
  /** Why the heuristic fallback was used. Absent for an LLM grade. */
  fallbackReason?: string;
};

export type ComponentResult = ScoreComponent;
