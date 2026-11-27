import { describe, expect, it } from "vitest";
import {
  copyPaster,
  manualCoder,
  neverDebugged,
  oneShotExpert,
  steadyImprover,
  unresolvedDebugger,
} from "./__fixtures__";
import { makeRun } from "./__fixtures__/build";
import { heuristicGrader } from "./grader";
import { computeScorecard, phaseReached } from "./index";
import type { ScoringInput } from "./types";

type Expected = {
  total: number;
  promptQuality: number;
  promptImprovement: number;
  testCases: number;
  debugTestCases: number;
};

const FIXTURES: Array<[string, ScoringInput, Expected]> = [
  ["oneShotExpert", oneShotExpert, { total: 92, promptQuality: 32, promptImprovement: 10, testCases: 30, debugTestCases: 20 }],
  ["steadyImprover", steadyImprover, { total: 79, promptQuality: 20, promptImprovement: 9, testCases: 30, debugTestCases: 20 }],
  ["neverDebugged", neverDebugged, { total: 80, promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 0 }],
  ["copyPaster", copyPaster, { total: 16, promptQuality: 0, promptImprovement: 1, testCases: 15, debugTestCases: 0 }],
  ["unresolvedDebugger", unresolvedDebugger, { total: 59, promptQuality: 12, promptImprovement: 10, testCases: 30, debugTestCases: 7 }],
  ["manualCoder", manualCoder, { total: 50, promptQuality: 0, promptImprovement: 0, testCases: 30, debugTestCases: 20 }],
];

function score(input: ScoringInput) {
  return computeScorecard(input, heuristicGrader(input));
}

function byKey(card: ReturnType<typeof score>, key: string) {
  const component = card.components.find((entry) => entry.key === key);
  if (!component) throw new Error(`no component ${key}`);
  return component;
}

describe("computeScorecard fixtures", () => {
  it.each(FIXTURES)("%s has the expected totals", (_name, input, expected) => {
    const card = score(input);
    expect(card.total).toBe(expected.total);
    expect(byKey(card, "prompt_quality").score).toBe(expected.promptQuality);
    expect(byKey(card, "prompt_improvement").score).toBe(expected.promptImprovement);
    expect(byKey(card, "test_cases").score).toBe(expected.testCases);
    expect(byKey(card, "debug_test_cases").score).toBe(expected.debugTestCases);
  });

  it.each(FIXTURES)("%s: components, maxima, and criteria add up", (_name, input) => {
    const card = score(input);
    expect(card.components.map((component) => component.key)).toEqual([
      "prompt_quality",
      "prompt_improvement",
      "test_cases",
      "debug_test_cases",
    ]);
    expect(card.components.map((component) => component.max)).toEqual([40, 10, 30, 20]);
    expect(card.total).toBe(card.components.reduce((sum, component) => sum + component.score, 0));
    for (const component of card.components) {
      expect(component.criteria.length).toBeGreaterThan(0);
      expect(component.score).toBe(component.criteria.reduce((sum, criterion) => sum + criterion.points, 0));
      expect(component.max).toBe(component.criteria.reduce((sum, criterion) => sum + criterion.max, 0));
      for (const criterion of component.criteria) {
        expect(Number.isInteger(criterion.points)).toBe(true);
        expect(criterion.points).toBeGreaterThanOrEqual(0);
        expect(criterion.points).toBeLessThanOrEqual(criterion.max);
      }
    }
  });

  it.each(FIXTURES)("%s: every criterion has concrete evidence", (_name, input) => {
    const card = score(input);
    for (const component of card.components) {
      for (const criterion of component.criteria) {
        expect(criterion.evidence.length).toBeGreaterThan(20);
        // A number or a name, never a pleasantry.
        expect(criterion.evidence).toMatch(/\d/);
        expect(criterion.evidence).not.toMatch(/good job|well done|could be improved|nice work/i);
      }
    }
  });

  it.each(FIXTURES)("%s serializes to JSON and back unchanged", (_name, input) => {
    const card = score(input);
    expect(JSON.parse(JSON.stringify(card))).toEqual(card);
  });
});

describe("scoring rules on fixtures", () => {
  it("gives the one-shot rule full improvement credit", () => {
    const improvement = byKey(score(oneShotExpert), "prompt_improvement");
    expect(improvement.score).toBe(10);
    expect(improvement.criteria[0]?.evidence).toBe("First prompt achieved 8/8; no refinement required.");
    expect(byKey(score(neverDebugged), "prompt_improvement").score).toBe(10);
  });

  it("gives repeated prompts 0 evolution", () => {
    const improvement = byKey(score(copyPaster), "prompt_improvement");
    expect(improvement.criteria[1]?.points).toBe(0);
    expect(improvement.criteria[1]?.evidence).toContain("2 revisions repeated the previous prompt");
  });

  it("shows partial debug credit with the failing names for an unresolved fix", () => {
    const debug = byKey(score(unresolvedDebugger), "debug_test_cases");
    expect(debug.criteria.map((criterion) => criterion.points)).toEqual([5, 0, 2]);
    expect(debug.criteria[0]?.evidence).toContain("still failing overwrite_does_not_evict");
  });

  it("scores a session submitted without debugging 0/20 with the not-attempted evidence", () => {
    const card = score(neverDebugged);
    const debug = byKey(card, "debug_test_cases");
    expect(debug.score).toBe(0);
    expect(debug.criteria[0]?.evidence).toContain("Debugging phase not attempted");
    expect(card.meta.debugAttempted).toBe(false);
    expect(card.meta.phaseReached).toBe("tests_passing");
  });

  it("scores a session with no prompts 0 for both prompt components", () => {
    const card = score(manualCoder);
    expect(byKey(card, "prompt_quality").criteria[0]?.evidence).toContain("No prompts sent; solution written manually.");
    expect(byKey(card, "prompt_improvement").score).toBe(0);
    expect(card.meta.debugResolved).toBe(true);
  });

  it("never counts the baseline run as a debug run", () => {
    const input: ScoringInput = {
      ...oneShotExpert,
      runs: oneShotExpert.runs.filter((run) => run.phase !== "debugging"),
    };
    const debug = byKey(score(input), "debug_test_cases");
    expect(debug.score).toBe(0);
    expect(debug.criteria[0]?.evidence).toContain("No test runs after the defect was introduced.");
    // A baseline that only looks like a debug run changes nothing.
    const mislabelled = input.runs.map((run) =>
      run.isInjectionBaseline ? { ...run, phase: "debugging" as const } : run,
    );
    expect(byKey(score({ ...input, runs: mislabelled }), "debug_test_cases").score).toBe(0);
  });

  it("reports meta: grader mode, counts, time, phase reached, debug flags", () => {
    const card = score(steadyImprover);
    expect(card.meta.graderMode).toBe("heuristic_fallback");
    expect(card.meta.timeUsedSec).toBe(480);
    expect(card.meta.phaseReached).toBe("debugging");
    expect(card.meta.debugAttempted).toBe(true);
    expect(card.meta.debugResolved).toBe(true);
    expect(card.meta.integrityCounts).toMatchObject({ paste: 1, tab_blur: 1, submit: 1 });
    expect(card.meta.rubricWeights).toEqual({ promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 });
    expect(card.meta.rawScores.prompt_quality).toEqual({ score: 20, max: 40 });
    expect(card.meta.warning).toBeUndefined();
    expect(phaseReached(copyPaster)).toBe("generating");
    expect(phaseReached(manualCoder)).toBe("debugging");
    expect(
      phaseReached({
        ...neverDebugged,
        runs: [...neverDebugged.runs, makeRun({ runNumber: 2, sec: 120, phase: "bug_injected", baseline: true })],
        session: { ...neverDebugged.session, debugStartedAt: null },
      }),
    ).toBe("bug_injected");
  });

  it("excludes grading calls from token usage", () => {
    const card = score(oneShotExpert);
    // Two billable turns: 520+... see build: 600+250 and 900+220. The 3,400 grading tokens are not counted.
    expect(card.tokenEfficiency.used).toBe(600 + 250 + 900 + 220);
    expect(card.tokenEfficiency.turns).toBe(2);
  });
});

describe("rubric weights", () => {
  const withWeights = (input: ScoringInput, weights: ScoringInput["challenge"]["rubricWeights"]): ScoringInput => ({
    ...input,
    challenge: { ...input.challenge, rubricWeights: weights },
  });

  it("rescales each component to 30/20/30/20 and the total still sums", () => {
    const card = score(
      withWeights(steadyImprover, { promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 }),
    );
    expect(card.components.map((component) => component.max)).toEqual([30, 20, 30, 20]);
    // PQ 20/40 -> 15, PI 9/10 -> 18, TC 30, DTC 20.
    expect(card.components.map((component) => component.score)).toEqual([15, 18, 30, 20]);
    expect(card.total).toBe(83);
    expect(card.meta.rubricWeights.promptImprovement).toBe(20);
    // Raw values stay in meta.
    expect(card.meta.rawScores.prompt_quality).toEqual({ score: 20, max: 40 });
    expect(card.meta.rawScores.prompt_improvement).toEqual({ score: 9, max: 10 });
    for (const component of card.components) {
      expect(component.score).toBe(component.criteria.reduce((sum, criterion) => sum + criterion.points, 0));
      expect(component.max).toBe(component.criteria.reduce((sum, criterion) => sum + criterion.max, 0));
    }
  });

  it("rounds half up when scaling", () => {
    // PQ raw 20 of 40 at weight 25 -> 12.5 -> 13.
    const card = score(
      withWeights(steadyImprover, { promptQuality: 25, promptImprovement: 25, testCases: 30, debugTestCases: 20 }),
    );
    expect(card.components[0]?.score).toBe(13);
  });

  it("falls back to the defaults and records a warning when weights do not sum to 100", () => {
    const card = score(
      withWeights(steadyImprover, { promptQuality: 50, promptImprovement: 20, testCases: 30, debugTestCases: 20 }),
    );
    expect(card.components.map((component) => component.max)).toEqual([40, 10, 30, 20]);
    expect(card.total).toBe(79);
    expect(card.meta.warning).toContain("summed to 120");
  });
});
