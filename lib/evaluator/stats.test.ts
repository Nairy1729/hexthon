import { describe, expect, it } from "vitest";
import {
  computeChallengeAverages,
  computeScatter,
  computeTiles,
  integrityIsFlagged,
  mean,
  median,
  totalBand,
} from "./stats";
import type { DashboardRow } from "./types";

function row(overrides: Partial<DashboardRow> = {}): DashboardRow {
  return {
    sessionId: "s1",
    candidateName: "Priya",
    candidateEmail: "priya@synthetic.verdict",
    isSynthetic: true,
    challengeId: "c1",
    challengeTitle: "LRU cache",
    language: "python",
    phase: "submitted",
    startedAt: "2026-11-26T10:00:00Z",
    submittedAt: "2026-11-26T10:30:00Z",
    scoreStatus: "completed",
    total: 90,
    totalOverridden: null,
    components: { promptQuality: 36, promptImprovement: 10, testCases: 30, debugTestCases: 14 },
    overriddenComponents: [],
    correctness: 44,
    tokensUsed: 4_000,
    tokenBudget: 20_000,
    savingsPct: 31.5,
    promptCount: 2,
    defectFixed: true,
    integrity: {},
    ...overrides,
  };
}

describe("mean and median", () => {
  it("handle empty, odd, and even lists", () => {
    expect(mean([])).toBeNull();
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(mean([1, 2, 6])).toBe(3);
  });
});

describe("computeTiles", () => {
  const rows = [
    row({ sessionId: "a", total: 90, tokensUsed: 4_000, savingsPct: 30, defectFixed: true }),
    row({ sessionId: "b", total: 70, totalOverridden: 80, tokensUsed: 8_000, savingsPct: 10, defectFixed: false }),
    row({ sessionId: "c", total: null, scoreStatus: "none", components: null, correctness: null, savingsPct: null, tokensUsed: 6_000, defectFixed: null, phase: "debugging" }),
  ];

  it("counts sessions and scored sessions", () => {
    const tiles = computeTiles(rows);
    expect(tiles.sessions).toBe(3);
    expect(tiles.scored).toBe(2);
  });

  it("averages the overridden total when present", () => {
    expect(computeTiles(rows).averageTotal).toBe(85);
  });

  it("takes the median total over scored sessions", () => {
    expect(computeTiles(rows).medianTotal).toBe(85);
    const five = [94, 62, 78, 37, 53].map((total, index) =>
      row({ sessionId: `m${index}`, total, scoreStatus: "completed" }),
    );
    expect(computeTiles(five).medianTotal).toBe(62);
  });

  it("takes the median tokens over every session and the savings over scored ones", () => {
    const tiles = computeTiles(rows);
    expect(tiles.medianTokens).toBe(6_000);
    expect(tiles.averageSavingsPct).toBe(20);
  });

  it("computes the defect-fixed rate over sessions that had a defect", () => {
    const tiles = computeTiles(rows);
    expect(tiles.defectFixedRate).toBe(50);
    expect(tiles.defectSessions).toBe(2);
  });

  it("returns null tiles for an empty list", () => {
    expect(computeTiles([])).toEqual({
      sessions: 0,
      scored: 0,
      averageTotal: null,
      medianTotal: null,
      medianTokens: null,
      averageSavingsPct: null,
      defectFixedRate: null,
      defectSessions: 0,
    });
  });
});

describe("computeScatter", () => {
  it("plots scored sessions with tokens as a share of the budget", () => {
    const data = computeScatter([
      row({ sessionId: "a", tokensUsed: 4_000, tokenBudget: 20_000, correctness: 44, promptCount: 3 }),
      row({ sessionId: "b", tokensUsed: 15_000, tokenBudget: 20_000, correctness: 20, promptCount: 0 }),
      row({ sessionId: "c", scoreStatus: "none", correctness: null }),
    ]);
    expect(data.points).toHaveLength(2);
    expect(data.points[0]).toMatchObject({ sessionId: "a", x: 20, y: 44, z: 3 });
    expect(data.points[1]).toMatchObject({ x: 75, y: 20, z: 1 });
    expect(data.medianX).toBe(47.5);
    expect(data.medianY).toBe(32);
  });

  it("uses the overridden total in the tooltip data", () => {
    const [point] = computeScatter([row({ total: 70, totalOverridden: 82 })]).points;
    expect(point?.total).toBe(82);
  });
});

describe("computeChallengeAverages", () => {
  it("averages each component per challenge, scored sessions only", () => {
    const averages = computeChallengeAverages([
      row({ components: { promptQuality: 30, promptImprovement: 10, testCases: 30, debugTestCases: 20 } }),
      row({ sessionId: "b", components: { promptQuality: 20, promptImprovement: 0, testCases: 20, debugTestCases: 0 } }),
      row({ sessionId: "c", challengeTitle: "Merge intervals", components: { promptQuality: 10, promptImprovement: 5, testCases: 15, debugTestCases: 5 } }),
      row({ sessionId: "d", scoreStatus: "none", components: null }),
    ]);
    expect(averages).toEqual([
      { challenge: "LRU cache", sessions: 2, promptQuality: 25, promptImprovement: 5, testCases: 25, debugTestCases: 10 },
      { challenge: "Merge intervals", sessions: 1, promptQuality: 10, promptImprovement: 5, testCases: 15, debugTestCases: 5 },
    ]);
  });
});

describe("integrity and bands", () => {
  it("flags 5 tab blurs or 3 pastes", () => {
    expect(integrityIsFlagged({ tab_blur: 4, paste: 2 })).toBe(false);
    expect(integrityIsFlagged({ tab_blur: 5 })).toBe(true);
    expect(integrityIsFlagged({ paste: 3 })).toBe(true);
  });

  it("colours totals by band", () => {
    expect(totalBand(80)).toBe("pass");
    expect(totalBand(79)).toBe("warn");
    expect(totalBand(50)).toBe("warn");
    expect(totalBand(49)).toBe("fail");
  });
});
