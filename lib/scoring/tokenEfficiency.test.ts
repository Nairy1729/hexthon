import { describe, expect, it } from "vitest";
import { makeInput, makeTurn } from "./__fixtures__/build";
import { computeTokenEfficiency, tokenBadge } from "./tokenEfficiency";
import type { ScoringLedgerRow } from "./types";

function row(overrides: Partial<ScoringLedgerRow> = {}): ScoringLedgerRow {
  return {
    requestType: "generate",
    billableToCandidate: true,
    promptTokens: 600,
    completionTokens: 200,
    actualTokens: 800,
    savedTokens: 0,
    estimatedCostUsd: 0.001,
    ...overrides,
  };
}

function inputWith(ledger: ScoringLedgerRow[], turnCount: number, budget = 10_000) {
  const input = makeInput({
    phase: "submitted",
    timeUsedSec: 10,
    turns: Array.from({ length: turnCount }, (_, index) =>
      makeTurn({ index, sec: index * 10, phase: "generating", prompt: `prompt ${index}` }),
    ),
    runs: [],
    events: [],
  });
  return { ...input, ledger, session: { ...input.session, tokenBudget: budget } };
}

describe("tokenBadge", () => {
  it("uses 0.4 and 0.75 as the cut-offs", () => {
    expect(tokenBadge(3999, 10_000)).toBe("lean");
    expect(tokenBadge(4000, 10_000)).toBe("balanced");
    expect(tokenBadge(7499, 10_000)).toBe("balanced");
    expect(tokenBadge(7500, 10_000)).toBe("heavy");
    expect(tokenBadge(1, 0)).toBe("heavy");
  });
});

describe("computeTokenEfficiency", () => {
  it("counts billable rows only and excludes grading calls", () => {
    const result = computeTokenEfficiency(
      inputWith(
        [
          row(),
          row({ promptTokens: 1000, completionTokens: 300, actualTokens: 1300, estimatedCostUsd: 0.002 }),
          row({ requestType: "grade", billableToCandidate: false, promptTokens: 5000, actualTokens: 5400, completionTokens: 400 }),
        ],
        2,
      ),
    );
    expect(result.used).toBe(2100);
    expect(result.costUsd).toBe(0.003);
    expect(result.turns).toBe(2);
    expect(result.avgTokensPerTurn).toBe(1050);
    expect(result.budget).toBe(10_000);
    expect(result.badge).toBe("lean");
  });

  it("computes savings on the prompt side: saved / (prompt tokens used + saved)", () => {
    const result = computeTokenEfficiency(
      inputWith([row({ promptTokens: 600, savedTokens: 400 }), row({ promptTokens: 400, savedTokens: 600 })], 2),
    );
    // saved 1000, prompt side used 1000 -> 1000 / 2000 = 50%.
    expect(result.saved).toBe(1000);
    expect(result.savingsPct).toBe(50);
  });

  it("reports 0 savings and 0 average with no ledger rows or turns", () => {
    const result = computeTokenEfficiency(inputWith([], 0));
    expect(result).toMatchObject({ used: 0, saved: 0, savingsPct: 0, costUsd: 0, turns: 0, avgTokensPerTurn: 0, badge: "lean" });
  });

  it("flags heavy use", () => {
    const result = computeTokenEfficiency(
      inputWith([row({ actualTokens: 8000, promptTokens: 7000, completionTokens: 1000 })], 1),
    );
    expect(result.badge).toBe("heavy");
  });
});

describe("computeTokenEfficiency with the token engine fields", () => {
  const baseRows = (turnIds: string[]) =>
    turnIds.map((id, index) =>
      row({
        promptTurnId: id,
        rawTokensEstimated: 1000,
        promptTokens: 600,
        savedTokens: 400,
        cachedTokens: index === 0 ? 0 : 250,
        techniques: index === 0 ? ["stable_prefix"] : ["stable_prefix", "code_elision"],
        contextBreakdown: { system: 300, summary: 0, history: 100, code: 150, prompt: 50, total: 600 },
        rawBreakdown: { system: 300, summary: 0, history: 450, code: 150, prompt: 100, total: 1000 },
      }),
    );

  it("nets the summarizer overhead out of the savings", () => {
    const input = inputWith([], 2);
    const ids = input.turns.map((turn) => turn.id);
    const ledger: ScoringLedgerRow[] = [
      ...baseRows(ids),
      row({ requestType: "summarize", billableToCandidate: false, promptTokens: 150, completionTokens: 50, actualTokens: 200, savedTokens: 0 }),
    ];
    const result = computeTokenEfficiency({ ...input, ledger });
    expect(result.savedGross).toBe(800);
    expect(result.overhead).toBe(200);
    expect(result.saved).toBe(600);
    // 600 / (1,200 prompt tokens sent + 600 saved)
    expect(result.savingsPct).toBeCloseTo(33.3, 1);
    expect(result.used).toBe(1600);
  });

  it("reports cached tokens, technique counts and per-turn raw vs sent", () => {
    const input = inputWith([], 2);
    const ledger = baseRows(input.turns.map((turn) => turn.id));
    const result = computeTokenEfficiency({ ...input, ledger });
    expect(result.cached).toBe(250);
    expect(result.techniqueCounts).toEqual({ stable_prefix: 2, code_elision: 1 });
    expect(result.perTurn?.map((turn) => [turn.turnIndex, turn.raw, turn.sent, turn.saved, turn.cached])).toEqual([
      [0, 1000, 600, 400, 0],
      [1, 1000, 600, 400, 250],
    ]);
    expect(result.perTurn?.[0]?.breakdown?.raw?.history).toBe(450);
  });

  it("clamps the savings percentage to 0 when overhead exceeds the savings", () => {
    const input = inputWith([], 1);
    const ledger: ScoringLedgerRow[] = [
      row({ promptTurnId: input.turns[0]?.id ?? null, savedTokens: 50 }),
      row({ requestType: "summarize", billableToCandidate: false, actualTokens: 400, savedTokens: 0 }),
    ];
    const result = computeTokenEfficiency({ ...input, ledger });
    expect(result.saved).toBe(-350);
    expect(result.savingsPct).toBe(0);
  });

  it("counts hints shown and accepted from the turns", () => {
    const input = inputWith([], 2);
    const turns = input.turns.map((turn, index) => ({
      ...turn,
      hintsShown:
        index === 0
          ? [
              { code: "statement_repeat", severity: "warn" as const, estimatedWaste: 120, accepted: true },
              { code: "vague", severity: "info" as const, estimatedWaste: 0, accepted: false },
            ]
          : [],
    }));
    const result = computeTokenEfficiency({ ...input, turns });
    expect(result.hints).toEqual({ shown: 2, accepted: 1 });
  });

  it("falls back to prompt + saved for raw when the ledger has no raw estimate", () => {
    const input = inputWith([], 1);
    const ledger = [row({ promptTurnId: input.turns[0]?.id ?? null, promptTokens: 600, savedTokens: 300 })];
    expect(computeTokenEfficiency({ ...input, ledger }).perTurn?.[0]?.raw).toBe(900);
  });
});
