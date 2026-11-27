import { describe, expect, it } from "vitest";
import { apportion, DEFAULT_WEIGHTS, resolveWeights, scaleComponent, weightFor } from "./weights";
import type { ComponentResult } from "./types";

const quality: ComponentResult = {
  key: "prompt_quality",
  score: 34,
  max: 40,
  criteria: [
    { label: "a", points: 5, max: 5, evidence: "e1" },
    { label: "b", points: 4, max: 5, evidence: "e2" },
    { label: "c", points: 3, max: 5, evidence: "e3" },
    { label: "d", points: 2, max: 5, evidence: "e4" },
    { label: "e", points: 5, max: 5, evidence: "e5" },
    { label: "f", points: 5, max: 5, evidence: "e6" },
    { label: "g", points: 5, max: 5, evidence: "e7" },
    { label: "h", points: 5, max: 5, evidence: "e8" },
  ],
};

describe("resolveWeights", () => {
  it("accepts weights that sum to 100", () => {
    const result = resolveWeights({ promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 });
    expect(result.warning).toBeUndefined();
    expect(result.weights).toEqual({ promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 });
  });

  it("falls back to 40/10/30/20 with a warning otherwise", () => {
    const wrongSum = resolveWeights({ promptQuality: 50, promptImprovement: 20, testCases: 30, debugTestCases: 20 });
    expect(wrongSum.weights).toEqual(DEFAULT_WEIGHTS);
    expect(wrongSum.warning).toContain("summed to 120");
    const negative = resolveWeights({ promptQuality: -10, promptImprovement: 60, testCases: 30, debugTestCases: 20 });
    expect(negative.weights).toEqual(DEFAULT_WEIGHTS);
    expect(negative.warning).toContain("not valid");
    const nan = resolveWeights({ promptQuality: Number.NaN, promptImprovement: 10, testCases: 30, debugTestCases: 20 });
    expect(nan.weights).toEqual(DEFAULT_WEIGHTS);
  });

  it("maps component keys to weight fields", () => {
    expect(weightFor(DEFAULT_WEIGHTS, "debug_test_cases")).toBe(20);
    expect(weightFor(DEFAULT_WEIGHTS, "prompt_improvement")).toBe(10);
  });
});

describe("apportion", () => {
  it("splits a target so the parts add up exactly", () => {
    expect(apportion([3.75, 3.75, 3.75, 3.75], 15)).toEqual([4, 4, 4, 3]);
    expect(apportion([1, 2, 3], 6)).toEqual([1, 2, 3]);
    expect(apportion([0.5, 0.5], 1)).toEqual([1, 0]);
    expect(apportion([2.4, 2.3, 2.3], 7)).toEqual([3, 2, 2]);
  });
});

describe("scaleComponent", () => {
  it("returns the component unchanged at the default weight", () => {
    expect(scaleComponent(quality, 40)).toBe(quality);
  });

  it("rescales to the weight: score = round(raw / default max * weight)", () => {
    const scaled = scaleComponent(quality, 30);
    expect(scaled.max).toBe(30);
    // 34 / 40 * 30 = 25.5 -> 26 (half up).
    expect(scaled.score).toBe(26);
    expect(scaled.criteria.reduce((sum, criterion) => sum + criterion.points, 0)).toBe(26);
    expect(scaled.criteria.reduce((sum, criterion) => sum + criterion.max, 0)).toBe(30);
    expect(scaled.criteria.every((criterion) => criterion.points <= criterion.max)).toBe(true);
    // Evidence and labels are untouched.
    expect(scaled.criteria.map((criterion) => criterion.evidence)).toEqual(quality.criteria.map((criterion) => criterion.evidence));
    expect(scaled.criteria.map((criterion) => criterion.label)).toEqual(quality.criteria.map((criterion) => criterion.label));
  });

  it("scales up as well", () => {
    const improvement: ComponentResult = {
      key: "prompt_improvement",
      score: 9,
      max: 10,
      criteria: [
        { label: "t", points: 5, max: 5, evidence: "x" },
        { label: "e", points: 4, max: 5, evidence: "y" },
      ],
    };
    const scaled = scaleComponent(improvement, 20);
    expect(scaled.score).toBe(18);
    expect(scaled.criteria.map((criterion) => criterion.points)).toEqual([10, 8]);
    expect(scaled.criteria.map((criterion) => criterion.max)).toEqual([10, 10]);
  });
});
