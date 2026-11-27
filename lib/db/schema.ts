import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const difficultyEnum = pgEnum("difficulty", ["easy", "medium", "hard"]);
export const languageEnum = pgEnum("language", ["python", "javascript"]);
export const visibilityEnum = pgEnum("visibility", ["public", "hidden"]);
export const phaseEnum = pgEnum("phase", [
  "not_started",
  "generating",
  "tests_passing",
  "bug_injected",
  "debugging",
  "submitted",
  "expired",
]);
export const executionStatusEnum = pgEnum("execution_status", [
  "queued",
  "running",
  "completed",
  "failed",
  "timed_out",
]);
export const requestTypeEnum = pgEnum("request_type", [
  "generate",
  "debug",
  "grade",
  "summarize",
]);
export const scorecardStatusEnum = pgEnum("scorecard_status", [
  "pending",
  "completed",
  "failed",
]);
export const graderModeEnum = pgEnum("grader_mode", ["llm", "heuristic_fallback"]);
export const integrityEventTypeEnum = pgEnum("integrity_event_type", [
  "session_start",
  "tests_passed",
  "tab_blur",
  "tab_focus",
  "paste",
  "run_tests",
  "bug_injected",
  "debug_started",
  "debug_resolved",
  "resubmit",
  "submit",
  "time_expired",
  "autosave",
  "budget_warning",
  "hint_accepted",
  "provider_fallback",
  "scorecard_viewed",
  "gate_withheld",
]);

export type RubricWeights = {
  promptQuality: number;
  promptImprovement: number;
  testCases: number;
  debugTestCases: number;
};

export type FunctionSignature = {
  python: string;
  javascript: string;
};

export type RegexReplaceTransform = {
  type: "regex_replace";
  pattern: string;
  flags: string;
  replacement: string;
  occurrence: number;
};

export type LineDeleteTransform = {
  type: "line_delete";
  pattern: string;
  occurrence: number;
};

export type ConstantShiftTransform = {
  type: "constant_shift";
  pattern: string;
  delta: number;
  occurrence: number;
};

export type BugTransform =
  | RegexReplaceTransform
  | LineDeleteTransform
  | ConstantShiftTransform;

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type ExecutionTestStatus = "passed" | "failed" | "error" | "timed_out";

/**
 * One test's outcome as stored in `execution_runs.results`. The stored row
 * keeps hidden-test details for evaluators; candidate responses go through
 * `lib/execution/sanitize.ts`.
 */
export type ExecutionResult = {
  testCaseId: string;
  name: string;
  visibility: "public" | "hidden";
  weight: number;
  status: ExecutionTestStatus;
  passed: boolean;
  args: JsonValue[];
  actual: JsonValue;
  expected: JsonValue;
  stdout: string;
  stderr: string;
  durationMs: number;
  /** 2 when the test timed out once and was run again. Absent for a single attempt. */
  attempts?: number;
};

export type TechniqueKey =
  | "stable_prefix"
  | "code_elision"
  | "rolling_summary"
  | "diff_context";

export type TechniqueFlags = Record<TechniqueKey, boolean>;

/** Token counts per section of one request. The sections sum to `total`. */
export type ContextBreakdown = {
  system: number;
  summary: number;
  history: number;
  code: number;
  prompt: number;
  total: number;
};

export type ContextStrategy = {
  /** Legacy rows only: "full_history" or "debug_current_code". */
  mode?: string;
  priorTurns: number;
  techniques: string[];
  flags?: TechniqueFlags;
  notes?: string[];
  /** True when the provider returned no usage and tiktoken estimated it. */
  usageEstimated?: boolean;
};

export type ContextSummary = {
  upToTurnIndex: number;
  goal: string;
  decisions: string[];
  openFailures: string[];
  constraints: string[];
  tokens: number;
  generatedAt: string;
  source: "llm" | "extractive";
};

export type HintShown = {
  code: string;
  severity: "info" | "warn";
  estimatedWaste: number;
  accepted: boolean;
};

export type ScoreComponentKey =
  | "prompt_quality"
  | "prompt_improvement"
  | "test_cases"
  | "debug_test_cases";

export type ScoreCriterion = {
  label: string;
  points: number;
  max: number;
  evidence: string;
};

export type ScoreComponent = {
  key: ScoreComponentKey;
  score: number;
  max: number;
  criteria: ScoreCriterion[];
};

export type GraderMode = "llm" | "heuristic_fallback";

/** The furthest phase a session reached before it closed. */
export type PhaseReached =
  | "generating"
  | "tests_passing"
  | "bug_injected"
  | "debugging";

export type TokenBadge = "lean" | "balanced" | "heavy";

export type TokenTurnStats = {
  turnIndex: number;
  /** Prompt-side tokens the naive request would have cost. */
  raw: number;
  /** Prompt-side tokens actually sent. */
  sent: number;
  cached: number;
  completion: number;
  saved: number;
  techniques: string[];
  /** Section sizes of the request. Evaluator view only. */
  breakdown?: { sent: ContextBreakdown | null; raw: ContextBreakdown | null };
};

export type TokenEfficiency = {
  /** The session's token budget. */
  budget: number;
  /** Billable tokens only: grading calls are excluded. */
  used: number;
  /** Net prompt-side tokens saved: gross savings minus the summarizer's overhead. */
  saved: number;
  /** `saved / (prompt-side tokens used + saved)`, as a percentage from 0 to 100. */
  savingsPct: number;
  costUsd: number;
  badge: TokenBadge;
  turns: number;
  avgTokensPerTurn: number;
  /** The fields below are absent from scorecards computed before the token engine. */
  savedGross?: number;
  /** Tokens the summarizer spent. Non-billable, subtracted from the savings. */
  overhead?: number;
  /** Prompt tokens served from the provider's prefix cache. */
  cached?: number;
  perTurn?: TokenTurnStats[];
  /** How many billable requests applied each technique. */
  techniqueCounts?: Record<string, number>;
  hints?: { shown: number; accepted: number };
};
export type ScorecardMeta = {
  graderMode: GraderMode;
  /** The weights the components were scaled to. */
  rubricWeights: RubricWeights;
  integrityCounts: Record<string, number>;
  timeUsedSec: number;
  phaseReached: PhaseReached;
  debugAttempted: boolean;
  debugResolved: boolean;
  /** Each component's score and max before scaling to the rubric weights. */
  rawScores: Record<ScoreComponentKey, { score: number; max: number }>;
  /** Set when the challenge weights were invalid and the defaults were used. */
  warning?: string;
};

export type ScorecardBreakdown = {
  total: number;
  components: ScoreComponent[];
  tokenEfficiency: TokenEfficiency;
  meta: ScorecardMeta;
};

/** One evaluator override of a component score. The computed breakdown is never changed; overrides are applied on top. */
export type ScoreOverride = {
  component: ScoreComponentKey;
  /** The computed score when the override was made, refreshed on every recompute. */
  original: number;
  value: number;
  reason: string;
  persona: string;
  at: string;
  /** True when a recompute lowered the component max and alue was clamped to it. */
  clamped?: boolean;
};

const defaultRubricWeights: RubricWeights = {
  promptQuality: 40,
  promptImprovement: 10,
  testCases: 30,
  debugTestCases: 20,
};

function timestamps() {
  return {
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  };
}

export const challenges = pgTable(
  "challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    statementMd: text("statement_md").notNull(),
    difficulty: difficultyEnum("difficulty").notNull(),
    languages: text("languages").array().notNull(),
    timeLimitMin: integer("time_limit_min").notNull(),
    tokenBudget: integer("token_budget").notNull(),
    rubricWeights: jsonb("rubric_weights")
      .$type<RubricWeights>()
      .notNull()
      .default(defaultRubricWeights),
    functionSignature: jsonb("function_signature")
      .$type<FunctionSignature>()
      .notNull(),
    isPublished: boolean("is_published").notNull().default(false),
    ...timestamps(),
  },
  (table) => [
    check(
      "challenges_languages_check",
      sql`${table.languages} <@ ARRAY['python', 'javascript']::text[]`,
    ),
  ],
);

export const testCases = pgTable(
  "test_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    inputJson: jsonb("input_json").$type<JsonValue>().notNull(),
    expectedJson: jsonb("expected_json").$type<JsonValue>().notNull(),
    visibility: visibilityEnum("visibility").notNull(),
    weight: integer("weight").notNull().default(1),
    orderIndex: integer("order_index").notNull(),
    ...timestamps(),
  },
  (table) => [index("test_cases_challenge_id_idx").on(table.challengeId)],
);

export const referenceSolutions = pgTable(
  "reference_solutions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    language: languageEnum("language").notNull(),
    code: text("code").notNull(),
    /** When the admin last ran this solution against every test. */
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
    /** Whether that run passed every test. Null until verified. */
    lastVerifiedPassed: boolean("last_verified_passed"),
    ...timestamps(),
  },
  (table) => [
    index("reference_solutions_challenge_id_idx").on(table.challengeId),
  ],
);

export const bugTemplates = pgTable(
  "bug_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    language: languageEnum("language").notNull(),
    transform: jsonb("transform").$type<BugTransform>().notNull(),
    targetTestNames: text("target_test_names").array().notNull(),
    /** 2 to 4 words naming the area of the defect. Server-only; never sent to a candidate. */
    localizationKeywords: text("localization_keywords")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Tests that failed when the admin last previewed this template on the reference. Null until previewed. */
    lastPreviewFailed: integer("last_preview_failed"),
    ...timestamps(),
  },
  (table) => [index("bug_templates_challenge_id_idx").on(table.challengeId)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    challengeId: uuid("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    candidateName: text("candidate_name").notNull(),
    candidateEmail: text("candidate_email").notNull(),
    language: languageEnum("language").notNull(),
    phase: phaseEnum("phase").notNull().default("not_started"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    seed: integer("seed").notNull(),
    injectedBugTemplateId: uuid("injected_bug_template_id").references(
      () => bugTemplates.id,
      { onDelete: "set null" },
    ),
    injectedDiff: text("injected_diff"),
    /** The candidate's own passing code, saved when the defect was injected. Server-only. */
    preInjectionCode: text("pre_injection_code"),
    /** The baseline run of the mutated code. */
    injectionRunId: uuid("injection_run_id").references(
      (): AnyPgColumn => executionRuns.id,
      { onDelete: "set null" },
    ),
    debugStartedAt: timestamp("debug_started_at", { withTimezone: true }),
    debugResolvedAt: timestamp("debug_resolved_at", { withTimezone: true }),
    currentCode: text("current_code").notNull().default(""),
    tokenBudget: integer("token_budget").notNull(),
    tokensUsed: integer("tokens_used").notNull().default(0),
    /** Rolling summary of older turns. Regenerated at most once per 2 new turns. */
    contextSummary: jsonb("context_summary").$type<ContextSummary>(),
    /** Hash of the code last sent to the model (diff_context). */
    lastCodeSentHash: text("last_code_sent_hash"),
    /** The code last sent to the model, the base for the next diff. Server-only. */
    lastCodeSent: text("last_code_sent"),
    /** Budget warning thresholds (50, 75, 90) already shown. */
    budgetWarningsSent: integer("budget_warnings_sent")
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    isSynthetic: boolean("is_synthetic").notNull().default(false),
    ...timestamps(),
  },
  (table) => [
    index("sessions_challenge_id_idx").on(table.challengeId),
    index("sessions_injected_bug_template_id_idx").on(
      table.injectedBugTemplateId,
    ),
  ],
);

export const promptTurns = pgTable(
  "prompt_turns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    turnIndex: integer("turn_index").notNull(),
    phase: phaseEnum("phase").notNull(),
    prompt: text("prompt").notNull(),
    responseText: text("response_text").notNull(),
    /** Gate mode for this reply: clarify, partial, or full. Null on rows from before the gate. */
    assistantMode: text("assistant_mode").$type<"clarify" | "partial" | "full">(),
    codeSnapshot: text("code_snapshot").notNull(),
    contextStrategy: jsonb("context_strategy").$type<ContextStrategy>().notNull(),
    promptTokens: integer("prompt_tokens").notNull(),
    completionTokens: integer("completion_tokens").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    hintsShown: jsonb("hints_shown").$type<HintShown[]>().notNull().default([]),
    ...timestamps(),
  },
  (table) => [index("prompt_turns_session_id_idx").on(table.sessionId)],
);

export const executionRuns = pgTable(
  "execution_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    turnIndex: integer("turn_index"),
    phase: phaseEnum("phase").notNull(),
    codeHash: text("code_hash").notNull(),
    /** The exact code that was run. Empty for rows from before it was stored. */
    code: text("code").notNull().default(""),
    /** True for the run of the mutated code recorded when a defect is injected. */
    isInjectionBaseline: boolean("is_injection_baseline").notNull().default(false),
    language: languageEnum("language").notNull(),
    results: jsonb("results").$type<ExecutionResult[]>().notNull(),
    passedCount: integer("passed_count").notNull(),
    totalCount: integer("total_count").notNull(),
    publicPassed: integer("public_passed").notNull(),
    hiddenPassed: integer("hidden_passed").notNull(),
    durationMs: integer("duration_ms").notNull(),
    status: executionStatusEnum("status").notNull(),
    ...timestamps(),
  },
  (table) => [index("execution_runs_session_id_idx").on(table.sessionId)],
);

export const tokenLedger = pgTable(
  "token_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    promptTurnId: uuid("prompt_turn_id").references(() => promptTurns.id, {
      onDelete: "set null",
    }),
    requestType: requestTypeEnum("request_type").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    rawTokensEstimated: integer("raw_tokens_estimated").notNull(),
    actualTokens: integer("actual_tokens").notNull(),
    promptTokens: integer("prompt_tokens").notNull(),
    completionTokens: integer("completion_tokens").notNull(),
    savedTokens: integer("saved_tokens").notNull(),
    techniques: text("techniques").array().notNull(),
    /** Prompt tokens served from the provider's prefix cache (already inside promptTokens). */
    cachedTokens: integer("cached_tokens").notNull().default(0),
    contextBreakdown: jsonb("context_breakdown").$type<ContextBreakdown>(),
    rawBreakdown: jsonb("raw_breakdown").$type<ContextBreakdown>(),
    techniqueFlags: jsonb("technique_flags").$type<TechniqueFlags>(),
    /** False for platform calls such as grading: they never count against the candidate's budget. */
    billableToCandidate: boolean("billable_to_candidate").notNull().default(true),
    estimatedCostUsd: numeric("estimated_cost_usd", {
      precision: 10,
      scale: 6,
    }).notNull(),
    ...timestamps(),
  },
  (table) => [
    index("token_ledger_session_id_idx").on(table.sessionId),
    index("token_ledger_prompt_turn_id_idx").on(table.promptTurnId),
  ],
);

export const integrityEvents = pgTable(
  "integrity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    type: integrityEventTypeEnum("type").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, JsonValue>>()
      .notNull()
      .default({}),
    ...timestamps(),
  },
  (table) => [index("integrity_events_session_id_idx").on(table.sessionId)],
);

export const scorecards = pgTable("scorecards", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => sessions.id, { onDelete: "cascade" }),
  total: integer("total").notNull(),
  promptQuality: integer("prompt_quality").notNull(),
  promptImprovement: integer("prompt_improvement").notNull(),
  testCases: integer("test_cases").notNull(),
  debugTestCases: integer("debug_test_cases").notNull(),
  breakdown: jsonb("breakdown").$type<ScorecardBreakdown>().notNull(),
  tokenEfficiency: jsonb("token_efficiency").$type<TokenEfficiency>().notNull(),
  evaluatorNote: text("evaluator_note"),
  /** Evaluator overrides, applied on top of the computed breakdown. */
  overrides: jsonb("overrides").$type<ScoreOverride[]>().notNull().default([]),
  /** The total with overrides applied. Null when there are none. */
  totalOverridden: integer("total_overridden"),
  /** Opaque token for the public candidate-view link /s/[token]. Cleared to revoke. */
  shareToken: text("share_token").unique(),
  shareExpiresAt: timestamp("share_expires_at", { withTimezone: true }),
  status: scorecardStatusEnum("status").notNull().default("pending"),
  graderMode: graderModeEnum("grader_mode"),
  computedAt: timestamp("computed_at", { withTimezone: true }),
  error: text("error"),
  /** 1 on the first computation, plus 1 for every recompute. */
  version: integer("version").notNull().default(1),
  ...timestamps(),
});

export const challengesRelations = relations(challenges, ({ many }) => ({
  testCases: many(testCases),
  referenceSolutions: many(referenceSolutions),
  bugTemplates: many(bugTemplates),
  sessions: many(sessions),
}));

export const testCasesRelations = relations(testCases, ({ one }) => ({
  challenge: one(challenges, {
    fields: [testCases.challengeId],
    references: [challenges.id],
  }),
}));

export const referenceSolutionsRelations = relations(
  referenceSolutions,
  ({ one }) => ({
    challenge: one(challenges, {
      fields: [referenceSolutions.challengeId],
      references: [challenges.id],
    }),
  }),
);

export const bugTemplatesRelations = relations(bugTemplates, ({ one, many }) => ({
  challenge: one(challenges, {
    fields: [bugTemplates.challengeId],
    references: [challenges.id],
  }),
  sessions: many(sessions),
}));

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
  challenge: one(challenges, {
    fields: [sessions.challengeId],
    references: [challenges.id],
  }),
  injectedBugTemplate: one(bugTemplates, {
    fields: [sessions.injectedBugTemplateId],
    references: [bugTemplates.id],
  }),
  promptTurns: many(promptTurns),
  executionRuns: many(executionRuns),
  tokenLedger: many(tokenLedger),
  integrityEvents: many(integrityEvents),
  scorecard: one(scorecards, {
    fields: [sessions.id],
    references: [scorecards.sessionId],
  }),
}));

export const promptTurnsRelations = relations(promptTurns, ({ one, many }) => ({
  session: one(sessions, {
    fields: [promptTurns.sessionId],
    references: [sessions.id],
  }),
  tokenLedger: many(tokenLedger),
}));

export const executionRunsRelations = relations(executionRuns, ({ one }) => ({
  session: one(sessions, {
    fields: [executionRuns.sessionId],
    references: [sessions.id],
  }),
}));

export const tokenLedgerRelations = relations(tokenLedger, ({ one }) => ({
  session: one(sessions, {
    fields: [tokenLedger.sessionId],
    references: [sessions.id],
  }),
  promptTurn: one(promptTurns, {
    fields: [tokenLedger.promptTurnId],
    references: [promptTurns.id],
  }),
}));

export const integrityEventsRelations = relations(integrityEvents, ({ one }) => ({
  session: one(sessions, {
    fields: [integrityEvents.sessionId],
    references: [sessions.id],
  }),
}));

export const scorecardsRelations = relations(scorecards, ({ one }) => ({
  session: one(sessions, {
    fields: [scorecards.sessionId],
    references: [sessions.id],
  }),
}));
