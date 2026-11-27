import { describe, expect, it } from "vitest";
import { makeInput, makeRun } from "./__fixtures__/build";
import { bestRunByWeightedScore, preInjectionRuns, scoreTestCases } from "./testCases";

function inputWithRuns(runs: ReturnType<typeof makeRun>[]) {
  return makeInput({ phase: "submitted", timeUsedSec: 100, turns: [], runs, events: [] });
}

describe("scoreTestCases", () => {
  it("scores 0 with the spec evidence when no run happened before submission", () => {
    const component = scoreTestCases(inputWithRuns([]));
    expect(component.score).toBe(0);
    expect(component.max).toBe(30);
    expect(component.criteria).toHaveLength(2);
    for (const criterion of component.criteria) {
      expect(criterion.points).toBe(0);
      expect(criterion.evidence).toContain("No test runs before submission.");
      expect(criterion.evidence).toMatch(/\d/);
    }
  });

  it("scores a full pass 10 plus 20", () => {
    const component = scoreTestCases(inputWithRuns([makeRun({ runNumber: 1, sec: 10, phase: "generating" })]));
    expect(component.score).toBe(30);
    expect(component.criteria[0]).toMatchObject({
      label: "Public tests",
      points: 10,
      max: 10,
      evidence: "Passed 3 of 3 public tests on run 1.",
    });
    expect(component.criteria[1]).toMatchObject({ label: "Hidden tests", points: 20, max: 20 });
    expect(component.criteria[1]?.evidence).toBe("Passed 5 of 5 hidden tests (weight 11 of 11) on run 1.");
  });

  it("weights hidden tests and names the failing ones in the evidence", () => {
    // long_sequence_interleaved has weight 3; update_refreshes_recency weight 2.
    const component = scoreTestCases(
      inputWithRuns([
        makeRun({ runNumber: 1, sec: 10, phase: "generating", failing: ["long_sequence_interleaved"] }),
      ]),
    );
    const hidden = component.criteria[1];
    // 8 of 11 weight passed: 8 / 11 * 20 = 14.5 -> 15 (half up).
    expect(hidden?.points).toBe(15);
    expect(hidden?.evidence).toBe(
      "Passed 4 of 5 hidden tests (weight 8 of 11) on run 1: failed long_sequence_interleaved.",
    );
  });

  it("rounds public points half up and names failing public tests", () => {
    const component = scoreTestCases(
      inputWithRuns([makeRun({ runNumber: 2, sec: 10, phase: "generating", failing: ["eviction_order"] })]),
    );
    // 2 of 3 public = 6.67 -> 7.
    expect(component.criteria[0]?.points).toBe(7);
    expect(component.criteria[0]?.evidence).toBe(
      "Passed 2 of 3 public tests on run 2: failed eviction_order.",
    );
  });

  it("picks the best weighted run and the latest on ties", () => {
    const runs = [
      makeRun({ runNumber: 1, sec: 10, phase: "generating", failing: ["capacity_one"] }),
      makeRun({ runNumber: 2, sec: 20, phase: "generating", failing: ["capacity_one", "eviction_order"] }),
      makeRun({ runNumber: 3, sec: 30, phase: "generating", failing: ["capacity_one"] }),
    ];
    expect(bestRunByWeightedScore(runs)?.runNumber).toBe(3);
    const component = scoreTestCases(inputWithRuns(runs));
    expect(component.criteria[0]?.evidence).toContain("on run 3");
  });

  it("ignores the baseline and every debugging-phase run", () => {
    const runs = [
      makeRun({ runNumber: 1, sec: 10, phase: "generating", failing: ["capacity_one", "eviction_order"] }),
      makeRun({ runNumber: 2, sec: 20, phase: "bug_injected", baseline: true }),
      makeRun({ runNumber: 3, sec: 30, phase: "debugging" }),
    ];
    expect(preInjectionRuns(runs).map((run) => run.runNumber)).toEqual([1]);
    const component = scoreTestCases(inputWithRuns(runs));
    expect(component.criteria[0]?.evidence).toContain("run 1");
    expect(component.score).toBeLessThan(30);
  });

  it("counts a run in tests_passing, after the first green", () => {
    const component = scoreTestCases(
      inputWithRuns([
        makeRun({ runNumber: 1, sec: 10, phase: "generating", failing: ["capacity_one"] }),
        makeRun({ runNumber: 2, sec: 20, phase: "tests_passing" }),
      ]),
    );
    expect(component.score).toBe(30);
  });
});
