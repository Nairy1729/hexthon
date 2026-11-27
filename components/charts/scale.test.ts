import { describe, expect, it } from "vitest";
import { linear, markerPath, niceTicks, thinTicks, truncateLabel } from "./scale";

describe("niceTicks", () => {
  it("returns 4 to 6 round ticks", () => {
    expect(niceTicks(0, 50)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(niceTicks(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(0, 3456)).toEqual([0, 1000, 2000, 3000, 4000]);
    for (const max of [1, 7, 13, 99, 420, 12_345, 987_654]) {
      const ticks = niceTicks(0, max);
      expect(ticks.length).toBeGreaterThanOrEqual(4);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks[0]).toBe(0);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    }
  });

  it("handles a flat or empty range", () => {
    expect(niceTicks(0, 0).length).toBeGreaterThanOrEqual(4);
    expect(niceTicks(Number.NaN, 1)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("linear", () => {
  it("maps domain onto range", () => {
    const scale = linear([0, 50], [200, 0]);
    expect(scale(0)).toBe(200);
    expect(scale(25)).toBe(100);
    expect(linear([3, 3], [10, 20])(3)).toBe(10);
  });
});

describe("truncateLabel", () => {
  it("adds an ellipsis only when needed", () => {
    expect(truncateLabel("Two Sum", 10)).toBe("Two Sum");
    expect(truncateLabel("Longest Palindrome", 8)).toBe("Longest…");
  });
});

describe("thinTicks", () => {
  it("keeps the ends and drops colliding labels", () => {
    const ticks = Array.from({ length: 20 }, (_, i) => `T${i + 1}`);
    const kept = thinTicks(ticks, 200, 24);
    expect(kept[0]).toBe("T1");
    expect(kept[kept.length - 1]).toBe("T20");
    expect(kept.length).toBeLessThan(ticks.length);
    expect(thinTicks(["a", "b", "c"], 600, 10)).toEqual(["a", "b", "c"]);
  });
});

describe("markerPath", () => {
  it("draws a closed path for every shape", () => {
    for (const shape of ["circle", "square", "triangle", "diamond"] as const) {
      expect(markerPath(shape, 10, 10, 4)).toMatch(/^M.*Z$/);
    }
  });
});
