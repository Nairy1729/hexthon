import { describe, expect, it } from "vitest";
import { neverDebugged, oneShotExpert, steadyImprover } from "@/lib/scoring/__fixtures__";
import { computeScorecard } from "@/lib/scoring";
import { heuristicGrader } from "@/lib/scoring/grader";
import { buildScorecardView, type ScorecardRecord } from "@/lib/scoring/view";
import type { ScoringInput } from "@/lib/scoring/types";
import { buildCompareColumn, parseCompareIds, sharedYMax } from "./build";

function column(input: ScoringInput) {
  const card = computeScorecard(input, heuristicGrader(input));
  const record: ScorecardRecord = {
    id: "r",
    sessionId: input.session.id,
    status: "completed",
    total: card.total,
    promptQuality: card.components[0]?.score ?? 0,
    promptImprovement: card.components[1]?.score ?? 0,
    testCases: card.components[2]?.score ?? 0,
    debugTestCases: card.components[3]?.score ?? 0,
    breakdown: card,
    tokenEfficiency: card.tokenEfficiency,
    graderMode: card.meta.graderMode,
    computedAt: new Date("2026-01-01T00:00:00Z"),
    error: null,
    version: 1,
    evaluatorNote: null,
    overrides: [],
    totalOverridden: null,
  };
  return buildCompareColumn(buildScorecardView({ input, record, audience: "evaluator" }), input);
}

describe("buildCompareColumn", () => {
  it("carries the four components with raw and scaled scores", () => {
    const col = column(steadyImprover);
    expect(col.components.map((c) => c.key)).toEqual(["prompt_quality", "prompt_improvement", "test_cases", "debug_test_cases"]);
    expect(col.components.reduce((sum, c) => sum + c.score, 0)).toBe(col.total);
    expect(col.components.every((c) => c.raw !== null && c.rawMax !== null)).toBe(true);
  });

  it("reports the defect, integrity chips and the first prompt with its heuristic breakdown", () => {
    const col = column(steadyImprover);
    expect(col.defect).toBe("fixed");
    expect(col.integrity).toEqual([
      { type: "tab_blur", count: 1 },
      { type: "paste", count: 1 },
      { type: "budget_warning", count: 0 },
      { type: "hint_accepted", count: 0 },
    ]);
    expect(col.firstPrompt?.text).toBe(steadyImprover.turns[0]?.prompt);
    expect(Object.keys(col.firstPrompt?.heuristic ?? {})).toEqual(["specificity", "constraints", "examples", "conciseness"]);
  });

  it("says none for a session that never had a defect", () => {
    expect(column(neverDebugged).defect).toBe("none");
  });
});

describe("sharedYMax", () => {
  it("is the same scale for every chart and ends on a 500 tick", () => {
    const cols = [column(steadyImprover), column(oneShotExpert)];
    const max = sharedYMax(cols);
    expect(max % 500).toBe(0);
    for (const col of cols) for (const turn of col.token.perTurn ?? []) expect(turn.raw).toBeLessThanOrEqual(max);
  });
});

describe("parseCompareIds", () => {
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";
  const c = "33333333-3333-4333-8333-333333333333";
  const d = "44444444-4444-4444-8444-444444444444";
  it("accepts two or three distinct ids", () => {
    expect(parseCompareIds(`${a},${b}`)).toEqual({ ok: true, ids: [a, b] });
    expect(parseCompareIds(`${a},${b},${c},${a}`)).toEqual({ ok: true, ids: [a, b, c] });
  });
  it("refuses one, four or malformed ids with a message naming the count", () => {
    expect(parseCompareIds(a)).toMatchObject({ ok: false, message: expect.stringContaining("1 selected") });
    expect(parseCompareIds(`${a},${b},${c},${d}`)).toMatchObject({ ok: false });
    expect(parseCompareIds(`${a},nope`)).toMatchObject({ ok: false, message: "One of the session ids is not valid." });
    expect(parseCompareIds(undefined)).toMatchObject({ ok: false });
  });
});
