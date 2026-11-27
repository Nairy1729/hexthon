import { describe, expect, it } from "vitest";
import { toScoringInput, type RawScoringRows } from "./load";

const T0 = new Date("2026-03-02T09:00:00Z");
const at = (sec: number) => new Date(T0.getTime() + sec * 1000);

function raw(overrides: Partial<RawScoringRows> = {}): RawScoringRows {
  const stamps = { createdAt: T0, updatedAt: T0 };
  return {
    session: {
      id: "s1",
      challengeId: "c1",
      candidateName: "Ada",
      candidateEmail: "ada@example.com",
      language: "python",
      phase: "submitted",
      startedAt: T0,
      deadlineAt: at(1800),
      submittedAt: at(600),
      seed: 7,
      injectedBugTemplateId: null,
      injectedDiff: null,
      preInjectionCode: null,
      injectionRunId: null,
      debugStartedAt: null,
      debugResolvedAt: null,
      currentCode: "",
      tokenBudget: 15000,
      tokensUsed: 900,
      contextSummary: null,
      lastCodeSentHash: null,
      lastCodeSent: null,
      budgetWarningsSent: [],
      isSynthetic: false,
      ...stamps,
    },
    challenge: {
      id: "c1",
      title: "LRU cache",
      slug: "lru-cache",
      statementMd: "Implement an LRU cache.",
      difficulty: "medium",
      languages: ["python"],
      timeLimitMin: 30,
      tokenBudget: 15000,
      rubricWeights: { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 },
      functionSignature: { python: "run_lru", javascript: "runLru" },
      isPublished: true,
      ...stamps,
    },
    testCases: [
      { id: "t2", challengeId: "c1", name: "hidden_a", inputJson: {}, expectedJson: 1, visibility: "hidden", weight: 3, orderIndex: 1, ...stamps },
      { id: "t1", challengeId: "c1", name: "public_a", inputJson: {}, expectedJson: 1, visibility: "public", weight: 1, orderIndex: 0, ...stamps },
    ],
    turns: [],
    runs: [],
    template: null,
    events: [],
    ledger: [],
    now: at(900),
    ...overrides,
  };
}

function runRow(id: string, sec: number, overrides: Partial<RawScoringRows["runs"][number]> = {}): RawScoringRows["runs"][number] {
  return {
    id,
    sessionId: "s1",
    turnIndex: null,
    phase: "generating",
    codeHash: "h",
    code: "def run_lru(): pass",
    isInjectionBaseline: false,
    language: "python",
    results: [
      { testCaseId: "t1", name: "public_a", visibility: "public", weight: 1, status: "passed", passed: true, args: [], actual: 1, expected: 1, stdout: "", stderr: "", durationMs: 1 },
      { testCaseId: "t2", name: "hidden_a", visibility: "hidden", weight: 3, status: "failed", passed: false, args: [], actual: 0, expected: 1, stdout: "", stderr: "", durationMs: 1 },
    ],
    passedCount: 1,
    totalCount: 2,
    publicPassed: 1,
    hiddenPassed: 0,
    durationMs: 10,
    status: "completed",
    createdAt: at(sec),
    updatedAt: at(sec),
    ...overrides,
  };
}

describe("toScoringInput", () => {
  it("orders test cases and numbers finished runs oldest first", () => {
    const input = toScoringInput(
      raw({
        runs: [
          runRow("r3", 300),
          runRow("r1", 100),
          runRow("rq", 150, { status: "queued" }),
          runRow("r2", 200, { isInjectionBaseline: true, phase: "bug_injected" }),
        ],
      }),
    );
    expect(input.testCases.map((test) => test.name)).toEqual(["public_a", "hidden_a"]);
    expect(input.runs.map((run) => [run.id, run.runNumber])).toEqual([
      ["r1", 1],
      ["r2", 2],
      ["r3", 3],
    ]);
    expect(input.runs[1]?.isInjectionBaseline).toBe(true);
  });

  it("computes the weighted score from the stored results", () => {
    const input = toScoringInput(raw({ runs: [runRow("r1", 100)] }));
    expect(input.runs[0]?.weightedScore).toBeCloseTo(0.25, 5);
  });

  it("takes the time used from the submit time, or the deadline for an expired session", () => {
    expect(toScoringInput(raw()).session.timeUsedSec).toBe(600);
    const expired = raw();
    const input = toScoringInput({
      ...expired,
      session: { ...expired.session, phase: "expired", submittedAt: null },
      now: at(5000),
    });
    expect(input.session.timeUsedSec).toBe(1800);
  });

  it("maps the injected template and the ledger", () => {
    const input = toScoringInput(
      raw({
        template: {
          id: "b1",
          challengeId: "c1",
          key: "eviction_boundary",
          title: "Evict at capacity",
          description: "Evicts one entry too early.",
          language: "python",
          transform: { type: "constant_shift", pattern: "x", delta: 1, occurrence: 1 },
          targetTestNames: [],
          localizationKeywords: ["evict", "capacity"],
          lastPreviewFailed: null,
          createdAt: T0,
          updatedAt: T0,
        },
        ledger: [
          {
            id: "l1",
            sessionId: "s1",
            promptTurnId: null,
            requestType: "grade",
            provider: "mock",
            model: "mock",
            rawTokensEstimated: 0,
            actualTokens: 3400,
            promptTokens: 3000,
            completionTokens: 400,
            savedTokens: 0,
            techniques: [],
            cachedTokens: 0,
            contextBreakdown: null,
            rawBreakdown: null,
            techniqueFlags: null,
            billableToCandidate: false,
            estimatedCostUsd: "0.004500",
            createdAt: T0,
            updatedAt: T0,
          },
        ],
      }),
    );
    expect(input.injectedTemplate?.localizationKeywords).toEqual(["evict", "capacity"]);
    expect(input.ledger).toEqual([
      {
        promptTurnId: null,
        rawTokensEstimated: 0,
        cachedTokens: 0,
        techniques: [],
        contextBreakdown: null,
        rawBreakdown: null,
        requestType: "grade",
        billableToCandidate: false,
        promptTokens: 3000,
        completionTokens: 400,
        actualTokens: 3400,
        savedTokens: 0,
        estimatedCostUsd: 0.0045,
      },
    ]);
  });
});
