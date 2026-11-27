import { describe, expect, it } from "vitest";
import type { Pace, PerTurnStats } from "./ledger";
import {
  averagePerPrompt,
  budgetWarning,
  compactLine,
  estimateLine,
  formatCost,
  meterLine,
  paceLine,
  savingsLine,
  sparklineRows,
  techniqueChips,
} from "./meter";

const turn = (index: number, overrides: Partial<PerTurnStats> = {}): PerTurnStats => ({
  turnIndex: index,
  raw: 2860,
  sent: 1120,
  cached: 300,
  completion: 200,
  saved: 1740,
  techniques: ["stable_prefix", "code_elision"],
  ...overrides,
});

describe("meter lines", () => {
  it("formats the used, left and cost row", () => {
    expect(meterLine({ used: 4210, budget: 12000, remaining: 7790, costUsd: 0.0063 })).toBe(
      "4,210 / 12,000 · 7,790 left · $0.0063",
    );
    expect(compactLine(4210, 12000)).toBe("4,210 / 12,000");
  });

  it("formats costs", () => {
    expect(formatCost(0)).toBe("$0.0000");
    expect(formatCost(0.0063)).toBe("$0.0063");
    expect(formatCost(1.234)).toBe("$1.23");
  });

  it("states the net savings with overhead, or that none exist yet", () => {
    expect(savingsLine({ savedNet: 3980, savingsPct: 41.2, optimizerOverhead: 210 })).toBe(
      "Saved 3,980 tokens (41%) · overhead 210",
    );
    expect(savingsLine({ savedNet: 500, savingsPct: 12, optimizerOverhead: 0 })).toBe(
      "Saved 500 tokens (12%)",
    );
    expect(savingsLine({ savedNet: 0, savingsPct: 0, optimizerOverhead: 0 })).toBe(
      "No savings yet — techniques apply from turn 2",
    );
    expect(savingsLine({ savedNet: -120, savingsPct: 0, optimizerOverhead: 300 })).toBe(
      "No savings yet — techniques apply from turn 2",
    );
  });
});

describe("budgetWarning", () => {
  const stats = { used: 9000, remaining: 3000, perTurn: [turn(0), turn(1), turn(2)] };

  it("is neutral at 50 percent", () => {
    expect(budgetWarning(50, stats)).toEqual({
      threshold: 50,
      tone: "neutral",
      text: "Half of your token budget is used. Specific prompts with test names tend to need fewer turns.",
    });
  });

  it("is amber at 75 percent with tokens left and prompts at the average", () => {
    // 9,000 used over 3 turns = 3,000 per prompt; 3,000 left = 1 prompt.
    expect(averagePerPrompt(stats)).toBe(3000);
    expect(budgetWarning(75, stats)).toMatchObject({
      tone: "amber",
      text: "75% used. About 3,000 tokens remain — roughly 1 prompt at your average.",
    });
    expect(budgetWarning(75, { used: 0, remaining: 3000, perTurn: [] }).text).toBe(
      "75% used. About 3,000 tokens remain.",
    );
  });

  it("is red at 90 percent", () => {
    expect(budgetWarning(90, stats)).toMatchObject({
      tone: "red",
      text: "90% used. Edit code manually where possible; one more large prompt may exhaust the budget.",
    });
  });
});

describe("paceLine", () => {
  const pace = (overrides: Partial<Pace>): Pace => ({
    elapsedSec: 600,
    remainingSec: 1320,
    tokensPerMin: 400,
    projectedUsedAtDeadline: 14000,
    willExhaust: true,
    minutesUntilExhaust: 9,
    ...overrides,
  });

  it("warns only when the budget will run out", () => {
    expect(paceLine(pace({}))).toBe("At this pace the budget runs out in ~9 min; 22 min remain.");
    expect(paceLine(pace({ willExhaust: false, minutesUntilExhaust: null }))).toBeNull();
  });
});

describe("sparklineRows", () => {
  it("keeps the last 12 turns, 1-based, with the tooltip text", () => {
    const rows = sparklineRows(Array.from({ length: 15 }, (_, index) => turn(index)));
    expect(rows).toHaveLength(12);
    expect(rows[0]?.turn).toBe(4);
    expect(rows[11]?.label).toBe("T15");
    expect(rows[2]?.tooltip).toBe(
      "Turn 6 · sent 1,120 · raw 2,860 · saved 1,740 · stable_prefix, code_elision",
    );
  });

  it("says none when no technique applied and handles an empty list", () => {
    expect(sparklineRows([turn(0, { techniques: [], saved: 0, raw: 1120 })])[0]?.tooltip).toBe(
      "Turn 1 · sent 1,120 · raw 1,120 · saved 0 · none",
    );
    expect(sparklineRows([])).toEqual([]);
  });
});

describe("techniqueChips and estimateLine", () => {
  it("lists techniques in fixed order with counts", () => {
    expect(techniqueChips({ rolling_summary: 2, stable_prefix: 5, diff_context: 0 })).toEqual([
      "stable_prefix x5",
      "rolling_summary x2",
    ]);
    expect(techniqueChips(undefined)).toEqual([]);
  });

  it("builds the composer estimate line", () => {
    expect(estimateLine(148, { request: 1320, raw: 2870 })).toBe(
      "~148 tokens · est. request 1,320 (raw 2,870)",
    );
    expect(estimateLine(148, null)).toBe("~148 tokens");
    expect(estimateLine(null, null)).toBe("0 tokens");
  });
});
