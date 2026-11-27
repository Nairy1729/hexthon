import { describe, expect, it } from "vitest";
import type { ScoreComponent, ScoreOverride } from "@/lib/db/schema";
import {
  effectiveComponents,
  overriddenTotal,
  reconcileOverrides,
  removeOverride,
  setOverride,
  validateOverride,
} from "./overrides";

function component(key: ScoreComponent["key"], score: number, max: number): ScoreComponent {
  return { key, score, max, criteria: [] };
}

const COMPONENTS = [
  component("prompt_quality", 32, 40),
  component("prompt_improvement", 10, 10),
  component("test_cases", 30, 30),
  component("debug_test_cases", 0, 20),
];

function override(partial: Partial<ScoreOverride> = {}): ScoreOverride {
  return {
    component: "debug_test_cases",
    original: 0,
    value: 15,
    reason: "Fixed the defect by hand in the editor.",
    persona: "evaluator",
    at: "2026-11-27T10:00:00.000Z",
    ...partial,
  };
}

describe("overriddenTotal", () => {
  it("is null without overrides and sums the scores in effect with them", () => {
    expect(overriddenTotal(COMPONENTS, [])).toBeNull();
    // 32 + 10 + 30 + 15
    expect(overriddenTotal(COMPONENTS, [override()])).toBe(87);
  });

  it("keeps the computed score on every component it does not touch", () => {
    const items = effectiveComponents(COMPONENTS, [override()]);
    expect(items.map((item) => [item.key, item.computed, item.score])).toEqual([
      ["prompt_quality", 32, 32],
      ["prompt_improvement", 10, 10],
      ["test_cases", 30, 30],
      ["debug_test_cases", 0, 15],
    ]);
    expect(items[3]?.override?.reason).toContain("Fixed the defect");
  });

  it("never reads above the component max", () => {
    expect(overriddenTotal(COMPONENTS, [override({ value: 99 })])).toBe(32 + 10 + 30 + 20);
  });

  it("does not change the computed components it was given", () => {
    const before = JSON.stringify(COMPONENTS);
    effectiveComponents(COMPONENTS, [override()]);
    reconcileOverrides(COMPONENTS, [override()]);
    expect(JSON.stringify(COMPONENTS)).toBe(before);
  });
});

describe("validateOverride", () => {
  const debug = COMPONENTS[3];

  it("accepts a whole number from 0 to the max with a reason of 10 characters", () => {
    expect(validateOverride(debug, 15, "Fixed by hand.")).toBeNull();
    expect(validateOverride(debug, 0, "ten chars!!")).toBeNull();
    expect(validateOverride(debug, 20, "ten chars!!")).toBeNull();
  });

  it("names the problem", () => {
    expect(validateOverride(debug, 21, "ten chars!!")).toBe("Enter a whole number from 0 to 20.");
    expect(validateOverride(debug, -1, "ten chars!!")).toBe("Enter a whole number from 0 to 20.");
    expect(validateOverride(debug, 7.5, "ten chars!!")).toBe("Enter a whole number from 0 to 20.");
    expect(validateOverride(debug, 5, "short")).toBe(
      "Give a reason of at least 10 characters (5 so far).",
    );
    expect(validateOverride(debug, 5, "         x")).toBe(
      "Give a reason of at least 10 characters (1 so far).",
    );
    expect(validateOverride(undefined, 5, "ten chars!!")).toBe(
      "That component does not exist on this scorecard.",
    );
  });
});

describe("setOverride and removeOverride", () => {
  it("replaces an override for the same component and clears it", () => {
    const first = override({ value: 10 });
    const second = override({ value: 15 });
    const list = setOverride([first], second);
    expect(list).toEqual([second]);
    expect(setOverride(list, override({ component: "test_cases", value: 25 }))).toHaveLength(2);
    expect(removeOverride(list, "debug_test_cases")).toEqual([]);
  });
});

describe("reconcileOverrides (a recompute)", () => {
  it("keeps the value and the reason, and refreshes the original", () => {
    const fresh = [...COMPONENTS.slice(0, 3), component("debug_test_cases", 8, 20)];
    const [entry] = reconcileOverrides(fresh, [override()]);
    expect(entry).toMatchObject({ original: 8, value: 15, reason: "Fixed the defect by hand in the editor." });
    expect(entry?.clamped).toBeUndefined();
  });

  it("clamps to the new max and flags it", () => {
    const smaller = [...COMPONENTS.slice(0, 3), component("debug_test_cases", 4, 10)];
    const [entry] = reconcileOverrides(smaller, [override({ value: 15 })]);
    expect(entry).toMatchObject({ original: 4, value: 10, clamped: true });
    expect(overriddenTotal(smaller, [entry!])).toBe(32 + 10 + 30 + 10);
  });

  it("drops an override for a component that no longer exists", () => {
    expect(reconcileOverrides(COMPONENTS.slice(0, 2), [override()])).toEqual([]);
  });

  it("clears a stale clamped flag when the value fits again", () => {
    const [entry] = reconcileOverrides(COMPONENTS, [override({ value: 12, clamped: true })]);
    expect(entry?.clamped).toBeUndefined();
  });
});
