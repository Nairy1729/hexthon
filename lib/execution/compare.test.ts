import { describe, expect, it } from "vitest";
import { deepEqualJson } from "./compare";

describe("deepEqualJson", () => {
  it("ignores object key order, including nested objects", () => {
    expect(deepEqualJson({ b: 1, a: { d: 2, c: 3 } }, { a: { c: 3, d: 2 }, b: 1 })).toBe(
      true,
    );
  });

  it("treats arrays as ordered", () => {
    expect(deepEqualJson([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(deepEqualJson([1, 2], [2, 1])).toBe(false);
    expect(deepEqualJson([{ b: 1, a: 2 }], [{ a: 2, b: 1 }])).toBe(true);
  });

  it("compares numbers within 1e-9", () => {
    expect(deepEqualJson(0, 1e-9)).toBe(true);
    expect(deepEqualJson(0, -1e-9)).toBe(true);
    expect(deepEqualJson(0, 2e-9)).toBe(false);
    expect(deepEqualJson(10.3, 10.3 + 1e-12)).toBe(true);
  });

  it("normalizes undefined to null", () => {
    expect(deepEqualJson(undefined, null)).toBe(true);
    expect(deepEqualJson({ count: undefined }, { count: null })).toBe(true);
    expect(deepEqualJson([undefined, 1], [null, 1])).toBe(true);
  });

  it("rejects different shapes and values", () => {
    expect(deepEqualJson({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqualJson([1], [1, 2])).toBe(false);
    expect(deepEqualJson(1, "1")).toBe(false);
    expect(deepEqualJson({}, [])).toBe(false);
  });
});
