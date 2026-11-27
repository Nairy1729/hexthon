import { describe, expect, it } from "vitest";
import { ALL_TECHNIQUES_ON } from "./flags";
import {
  buildGenerateLedgerValues,
  computePace,
  computeTokenStats,
  pendingWarnings,
  readCachedTokens,
  type StatsLedgerRow,
} from "./ledger";

const breakdown = { system: 300, summary: 0, history: 0, code: 100, prompt: 50, total: 450 };

function row(overrides: Partial<StatsLedgerRow>): StatsLedgerRow {
  return {
    turnIndex: 0,
    requestType: "generate",
    billable: true,
    rawTokensEstimated: 1000,
    promptTokens: 600,
    completionTokens: 200,
    actualTokens: 800,
    cachedTokens: 300,
    savedTokens: 400,
    techniques: ["stable_prefix"],
    costUsd: 0.001,
    ...overrides,
  };
}

const session = {
  tokenBudget: 12_000,
  startedAt: new Date("2026-11-27T10:00:00Z"),
  deadlineAt: new Date("2026-11-27T11:00:00Z"),
  budgetWarningsSent: [75, 50],
};

describe("buildGenerateLedgerValues", () => {
  const values = buildGenerateLedgerValues({
    sessionId: "s",
    promptTurnId: "t",
    requestType: "generate",
    provider: "mock",
    model: "verdict-mock",
    promptTokens: 700,
    completionTokens: 150,
    cachedTokens: 9_999,
    estimatedCostUsd: 0.000123456,
    rawTokensEstimated: 2_000,
    techniques: ["stable_prefix", "code_elision"],
    techniqueFlags: ALL_TECHNIQUES_ON,
    contextBreakdown: breakdown,
    rawBreakdown: breakdown,
  });

  it("follows the ledger contract", () => {
    expect(values.actualTokens).toBe(850);
    expect(values.savedTokens).toBe(1_300);
    expect(values.billableToCandidate).toBe(true);
    expect(values.estimatedCostUsd).toBe("0.000123");
  });

  it("caps cached tokens at the prompt tokens", () => {
    expect(values.cachedTokens).toBe(700);
  });

  it("never reports negative savings", () => {
    const worse = buildGenerateLedgerValues({
      ...values,
      requestType: "generate",
      techniqueFlags: ALL_TECHNIQUES_ON,
      estimatedCostUsd: 0,
      rawTokensEstimated: 100,
      promptTokens: 500,
    });
    expect(worse.savedTokens).toBe(0);
  });
});

describe("readCachedTokens", () => {
  it("prefers the normalized usage, then Anthropic, then OpenAI, then 0", () => {
    expect(readCachedTokens({ inputTokenDetails: { cacheReadTokens: 12 } }, undefined)).toBe(12);
    expect(readCachedTokens(undefined, { anthropic: { cacheReadInputTokens: 34 } })).toBe(34);
    expect(readCachedTokens(undefined, { openai: { cachedPromptTokens: 56 } })).toBe(56);
    expect(readCachedTokens({ inputTokenDetails: {} }, {})).toBe(0);
    expect(readCachedTokens(undefined, { openai: { cachedPromptTokens: "x" } })).toBe(0);
  });
});

describe("readCachedTokens on Gemini", () => {
  // The shape the AI SDK returns for gemini-2.5-flash with implicit caching.
  const googleUsage = {
    inputTokens: 3200,
    outputTokens: 180,
    cachedInputTokens: 2048,
    inputTokenDetails: { cacheReadTokens: 2048 },
  };
  const googleMetadata = { google: { usageMetadata: { cachedContentTokenCount: 2048 } } };

  it("reads usage.cachedInputTokens first", () => {
    expect(readCachedTokens(googleUsage, googleMetadata)).toBe(2048);
    expect(readCachedTokens({ cachedInputTokens: 1500 }, googleMetadata)).toBe(1500);
  });

  it("falls back to inputTokenDetails.cacheReadTokens, then the Google metadata", () => {
    expect(readCachedTokens({ inputTokenDetails: { cacheReadTokens: 900 } }, googleMetadata)).toBe(900);
    expect(readCachedTokens({}, googleMetadata)).toBe(2048);
    expect(readCachedTokens(undefined, googleMetadata)).toBe(2048);
  });

  it("skips a normalized 0 when the provider metadata reports a count", () => {
    expect(readCachedTokens({ cachedInputTokens: 0 }, googleMetadata)).toBe(2048);
  });

  it("reports 0 when Gemini reports nothing, never an estimate", () => {
    expect(readCachedTokens({ inputTokens: 3200 } as never, { google: { usageMetadata: {} } })).toBe(0);
    expect(readCachedTokens({ cachedInputTokens: undefined }, { google: { usageMetadata: { cachedContentTokenCount: null } } })).toBe(0);
  });
});

describe("computeTokenStats", () => {
  const now = new Date("2026-11-27T10:10:00Z");
  const rows = [
    row({ turnIndex: 0, savedTokens: 0, rawTokensEstimated: 600, cachedTokens: 0, techniques: ["stable_prefix"] }),
    row({ turnIndex: 1, techniques: ["stable_prefix", "code_elision"] }),
    row({ turnIndex: 2, techniques: ["stable_prefix", "code_elision", "rolling_summary"] }),
    row({
      turnIndex: null,
      requestType: "summarize",
      billable: false,
      promptTokens: 120,
      completionTokens: 80,
      actualTokens: 200,
      savedTokens: 0,
      cachedTokens: 0,
      costUsd: 0.0005,
    }),
    row({ turnIndex: null, requestType: "grade", billable: false, actualTokens: 5_000, promptTokens: 4_000, completionTokens: 1_000 }),
  ];
  const stats = computeTokenStats(rows, session, now);

  it("counts billable rows only toward use", () => {
    expect(stats.used).toBe(2_400);
    expect(stats.remaining).toBe(9_600);
    expect(stats.pct).toBe(20);
    expect(stats.promptSide).toBe(1_800);
    expect(stats.completionSide).toBe(600);
    expect(stats.cached).toBe(600);
    expect(stats.costUsd).toBeCloseTo(0.003, 6);
  });

  it("nets the summarizer overhead out of the savings", () => {
    expect(stats.savedGross).toBe(800);
    expect(stats.optimizerOverhead).toBe(200);
    expect(stats.savedNet).toBe(600);
    expect(stats.savingsPct).toBeCloseTo((600 / (1_800 + 600)) * 100, 1);
  });

  it("reports 0 savings, not a negative share, when overhead exceeds savings", () => {
    const small = computeTokenStats(
      [row({ savedTokens: 50 }), row({ turnIndex: null, requestType: "summarize", billable: false, actualTokens: 300 })],
      session,
      now,
    );
    expect(small.savedNet).toBe(-250);
    expect(small.savingsPct).toBe(0);
  });

  it("lists billable turns in order", () => {
    expect(stats.perTurn.map((turn) => turn.turnIndex)).toEqual([0, 1, 2]);
    expect(stats.perTurn[1]).toEqual({
      turnIndex: 1,
      raw: 1_000,
      sent: 600,
      cached: 300,
      completion: 200,
      techniques: ["stable_prefix", "code_elision"],
      saved: 400,
    });
  });

  it("returns warnings sent in ascending order", () => {
    expect(stats.warningsSent).toEqual([50, 75]);
  });

  it("handles a session with no rows", () => {
    const empty = computeTokenStats([], session, now);
    expect(empty.used).toBe(0);
    expect(empty.savingsPct).toBe(0);
    expect(empty.pace.willExhaust).toBe(false);
  });
});

describe("computePace", () => {
  const startedAt = new Date("2026-11-27T10:00:00Z");
  const deadlineAt = new Date("2026-11-27T11:00:00Z");

  it("projects usage at the deadline from the rate so far", () => {
    const pace = computePace({
      used: 6_000,
      budget: 12_000,
      turns: 4,
      startedAt,
      deadlineAt,
      now: new Date("2026-11-27T10:20:00Z"),
    });
    expect(pace.elapsedSec).toBe(1_200);
    expect(pace.remainingSec).toBe(2_400);
    expect(pace.tokensPerMin).toBe(300);
    expect(pace.projectedUsedAtDeadline).toBe(18_000);
    expect(pace.willExhaust).toBe(true);
    expect(pace.minutesUntilExhaust).toBe(20);
  });

  it("does not warn when the projection stays within the budget", () => {
    const pace = computePace({
      used: 2_000,
      budget: 12_000,
      turns: 3,
      startedAt,
      deadlineAt,
      now: new Date("2026-11-27T10:30:00Z"),
    });
    expect(pace.projectedUsedAtDeadline).toBe(4_000);
    expect(pace.willExhaust).toBe(false);
    expect(pace.minutesUntilExhaust).toBeNull();
  });

  it("stays quiet before 2 turns or 2 minutes", () => {
    const early = { used: 9_000, budget: 10_000, startedAt, deadlineAt };
    expect(
      computePace({ ...early, turns: 1, now: new Date("2026-11-27T10:10:00Z") }).willExhaust,
    ).toBe(false);
    expect(
      computePace({ ...early, turns: 3, now: new Date("2026-11-27T10:01:00Z") }).willExhaust,
    ).toBe(false);
  });

  it("handles a session that has not started", () => {
    const pace = computePace({
      used: 0,
      budget: 100,
      turns: 0,
      startedAt: null,
      deadlineAt: null,
      now: new Date(),
    });
    expect(pace.elapsedSec).toBe(0);
    expect(pace.willExhaust).toBe(false);
  });
});

describe("pendingWarnings", () => {
  it("returns crossed thresholds that were not sent yet", () => {
    expect(pendingWarnings(49.9, [])).toEqual([]);
    expect(pendingWarnings(50, [])).toEqual([50]);
    expect(pendingWarnings(80, [50])).toEqual([75]);
    expect(pendingWarnings(95, [])).toEqual([50, 75, 90]);
    expect(pendingWarnings(95, [50, 75, 90])).toEqual([]);
  });
});
