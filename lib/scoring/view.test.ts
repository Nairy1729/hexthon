import { describe, expect, it } from "vitest";
import { oneShotExpert, steadyImprover, neverDebugged, unresolvedDebugger } from "./__fixtures__";
import { HIDDEN_NAMES, TEMPLATE } from "./__fixtures__/build";
import { heuristicGrader } from "./grader";
import { computeScorecard } from "./index";
import { buildScorecardView, type ScorecardRecord } from "./view";
import type { ScoringInput } from "./types";

function recordFor(input: ScoringInput): ScorecardRecord {
  const card = computeScorecard(input, heuristicGrader(input));
  return {
    id: "card-1",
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
    evaluatorNote: "Strong debugging.",
    overrides: [],
    totalOverridden: null,
  };
}

describe("buildScorecardView: candidate", () => {
  it.each([
    ["oneShotExpert", oneShotExpert],
    ["steadyImprover", steadyImprover],
    ["unresolvedDebugger", unresolvedDebugger],
  ])("%s carries no hidden test name, defect detail, code, or evaluator section", (_name, input) => {
    const view = buildScorecardView({ input, record: recordFor(input), audience: "candidate" });
    const json = JSON.stringify(view);
    for (const name of HIDDEN_NAMES) expect(json).not.toContain(name);
    for (const secret of [TEMPLATE.key, TEMPLATE.title, TEMPLATE.description, ...TEMPLATE.localizationKeywords.map((word) => `keyword "${word}"`)]) {
      expect(json).not.toContain(secret);
    }
    if (input.session.preInjectionCode) expect(json).not.toContain(input.session.preInjectionCode);
    expect(view.evaluator).toBeUndefined();
    expect(view.scorecard.breakdown.meta.integrityCounts).toEqual({});
    expect(json).not.toContain("Strong debugging.");
    expect(view.scorecard.total).toBe(recordFor(input).total);
  });

  it("strips code from the timeline", () => {
    const view = buildScorecardView({ input: steadyImprover, record: recordFor(steadyImprover), audience: "candidate" });
    expect(view.timeline.length).toBeGreaterThan(0);
    for (const entry of view.timeline) {
      if (entry.kind !== "phase") expect(entry.code).toBeNull();
    }
  });

  it("marks when the defect was injected", () => {
    const view = buildScorecardView({ input: steadyImprover, record: recordFor(steadyImprover), audience: "candidate" });
    expect(view.injectedAt).not.toBeNull();
    const none = buildScorecardView({ input: neverDebugged, record: recordFor(neverDebugged), audience: "candidate" });
    expect(none.injectedAt).toBeNull();
  });
});

describe("buildScorecardView: evaluator", () => {
  it("includes the defect, hidden details, integrity log, transcript, and note", () => {
    const view = buildScorecardView({ input: steadyImprover, record: recordFor(steadyImprover), audience: "evaluator" });
    const evaluator = view.evaluator;
    expect(evaluator).toBeDefined();
    expect(evaluator?.defect?.key).toBe(TEMPLATE.key);
    expect(evaluator?.defect?.keywords).toEqual(TEMPLATE.localizationKeywords);
    expect(evaluator?.defect?.preInjectionCode).toBe(steadyImprover.session.preInjectionCode);
    expect(evaluator?.defect?.mutatedCode).not.toBe(evaluator?.defect?.preInjectionCode);
    expect(evaluator?.hiddenDetails.map((detail) => detail.label)).toEqual([
      expect.stringContaining("Best run before the defect"),
      expect.stringContaining("Final debug run"),
    ]);
    for (const detail of evaluator?.hiddenDetails ?? []) {
      expect(detail.rows.length).toBe(HIDDEN_NAMES.length);
      expect(detail.rows.every((row) => HIDDEN_NAMES.includes(row.name))).toBe(true);
    }
    expect(evaluator?.integrity.events.some((event) => event.type === "paste")).toBe(true);
    expect(evaluator?.integrity.events.some((event) => event.type === "autosave")).toBe(false);
    expect(evaluator?.integrity.counts.paste).toBe(1);
    expect(evaluator?.transcript.length).toBe(steadyImprover.turns.length);
    expect(evaluator?.note).toBe("Strong debugging.");
    expect(view.scorecard.breakdown.components.flatMap((c) => c.criteria).map((c) => c.evidence).join(" ")).toContain(
      "keyword",
    );
  });

  it("has no defect and one hidden table for a session that never debugged", () => {
    const view = buildScorecardView({ input: neverDebugged, record: recordFor(neverDebugged), audience: "evaluator" });
    expect(view.evaluator?.defect).toBeNull();
    expect(view.evaluator?.hiddenDetails).toHaveLength(1);
  });
});
