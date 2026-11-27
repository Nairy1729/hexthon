import type { ExecutionResult } from "@/lib/db/schema";
import { lruCache } from "@/lib/db/seed/lru-cache";
import type { Phase } from "@/lib/session/engine";
import type {
  ScoringEvent,
  ScoringInput,
  ScoringLedgerRow,
  ScoringRun,
  ScoringTemplate,
  ScoringTestCase,
  ScoringTurn,
} from "../types";

/** Fixed clock so fixtures are deterministic. */
const T0 = Date.parse("2026-03-02T09:00:00Z");
export const at = (sec: number): Date => new Date(T0 + sec * 1000);

export const STATEMENT = lruCache.statementMd;

export const TEST_CASES: ScoringTestCase[] = lruCache.testCases.map((test) => ({
  id: `tc-${test.orderIndex}`,
  name: test.name,
  visibility: test.visibility,
  weight: test.weight,
  orderIndex: test.orderIndex,
}));

export const PUBLIC_NAMES = TEST_CASES.filter((test) => test.visibility === "public").map((test) => test.name);
export const HIDDEN_NAMES = TEST_CASES.filter((test) => test.visibility === "hidden").map((test) => test.name);

function resultsFor(failing: readonly string[]): ExecutionResult[] {
  return lruCache.testCases.map((test, index) => {
    const passed = !failing.includes(test.name);
    return {
      testCaseId: `tc-${test.orderIndex}`,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      status: passed ? "passed" : "failed",
      passed,
      args: test.inputJson.args,
      actual: passed ? test.expectedJson : null,
      expected: test.expectedJson,
      stdout: "",
      stderr: "",
      durationMs: 10 + index,
    };
  });
}

let runCounter = 0;

export function makeRun(options: {
  runNumber: number;
  sec: number;
  phase: Phase;
  failing?: readonly string[];
  baseline?: boolean;
  code?: string;
}): ScoringRun {
  runCounter += 1;
  const results = resultsFor(options.failing ?? []);
  const passedWeight = results.reduce((sum, result) => sum + (result.passed ? result.weight : 0), 0);
  const totalWeight = results.reduce((sum, result) => sum + result.weight, 0);
  return {
    id: `run-${runCounter}`,
    runNumber: options.runNumber,
    phase: options.phase,
    isInjectionBaseline: options.baseline ?? false,
    status: "completed",
    code: options.code ?? `code for run ${options.runNumber}`,
    results,
    passedCount: results.filter((result) => result.passed).length,
    totalCount: results.length,
    publicPassed: results.filter((result) => result.passed && result.visibility === "public").length,
    hiddenPassed: results.filter((result) => result.passed && result.visibility === "hidden").length,
    weightedScore: passedWeight / totalWeight,
    durationMs: 1200,
    createdAt: at(options.sec),
  };
}

export function makeTurn(options: {
  index: number;
  sec: number;
  phase: Phase;
  prompt: string;
  promptTokens?: number;
  completionTokens?: number;
}): ScoringTurn {
  return {
    id: `turn-${options.index}`,
    turnIndex: options.index,
    phase: options.phase,
    prompt: options.prompt,
    responseText: "Here is the code.\n\n```python\ndef run_lru(capacity, ops):\n    return []\n```",
    promptTokens: options.promptTokens ?? 600,
    completionTokens: options.completionTokens ?? 250,
    createdAt: at(options.sec),
  };
}

export function makeEvent(
  type: string,
  sec: number,
  metadata: ScoringEvent["metadata"] = {},
): ScoringEvent {
  return { id: `event-${type}-${sec}`, type, metadata, createdAt: at(sec) };
}

export const TEMPLATE: ScoringTemplate = {
  key: "eviction_boundary",
  title: "Evict at capacity",
  description: "Evicts when the cache reaches capacity instead of only when it exceeds capacity.",
  localizationKeywords: ["evict", "capacity", "boundary"],
};

export const RECENCY_TEMPLATE: ScoringTemplate = {
  key: "get_skips_recency",
  title: "Get does not refresh recency",
  description: "A successful get no longer marks the key as most recently used.",
  localizationKeywords: ["recency", "refresh"],
};

export function ledgerFor(turns: ScoringTurn[]): ScoringLedgerRow[] {
  const rows: ScoringLedgerRow[] = turns.map((turn) => ({
    requestType: turn.phase === "debugging" ? "debug" : "generate",
    billableToCandidate: true,
    promptTokens: turn.promptTokens,
    completionTokens: turn.completionTokens,
    actualTokens: turn.promptTokens + turn.completionTokens,
    savedTokens: 0,
    estimatedCostUsd: 0.0004,
  }));
  // A grading call is on the ledger too, and must never count against the candidate.
  rows.push({
    requestType: "grade",
    billableToCandidate: false,
    promptTokens: 3000,
    completionTokens: 400,
    actualTokens: 3400,
    savedTokens: 0,
    estimatedCostUsd: 0.0007,
  });
  return rows;
}

export function makeInput(overrides: {
  phase: "submitted" | "expired";
  timeUsedSec: number;
  turns: ScoringTurn[];
  runs: ScoringRun[];
  events: ScoringEvent[];
  template?: ScoringTemplate | null;
  debugStartedSec?: number;
  debugResolvedSec?: number;
  tokensUsed?: number;
}): ScoringInput {
  const billable = ledgerFor(overrides.turns).filter((row) => row.billableToCandidate);
  const used = billable.reduce((sum, row) => sum + row.actualTokens, 0);
  return {
    session: {
      id: "session-fixture",
      candidateName: "Fixture Candidate",
      language: "python",
      phase: overrides.phase,
      startedAt: at(0),
      deadlineAt: at(1800),
      submittedAt: overrides.phase === "submitted" ? at(overrides.timeUsedSec) : null,
      debugStartedAt: overrides.debugStartedSec === undefined ? null : at(overrides.debugStartedSec),
      debugResolvedAt: overrides.debugResolvedSec === undefined ? null : at(overrides.debugResolvedSec),
      tokenBudget: 15000,
      tokensUsed: overrides.tokensUsed ?? used,
      timeUsedSec: overrides.timeUsedSec,
      preInjectionCode: overrides.runs.some((run) => run.isInjectionBaseline) ? "pre-injection code" : null,
    },
    challenge: {
      id: "challenge-lru",
      title: lruCache.title,
      slug: lruCache.slug,
      difficulty: lruCache.difficulty,
      statementMd: STATEMENT,
      functionSignature: lruCache.functionSignature,
      rubricWeights: { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 },
      tokenBudget: lruCache.tokenBudget,
    },
    testCases: TEST_CASES,
    turns: overrides.turns,
    runs: overrides.runs,
    injectedTemplate: overrides.template ?? null,
    integrityEvents: overrides.events,
    ledger: ledgerFor(overrides.turns),
  };
}
