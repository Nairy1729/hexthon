import { describe, expect, it } from "vitest";
import { mulberry32, shuffle } from "./prng";

describe("mulberry32", () => {
  it("returns the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect(Array.from({ length: 10 }, a)).toEqual(Array.from({ length: 10 }, b));
  });

  it("returns different sequences for different seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it("stays within [0, 1)", () => {
    const rng = mulberry32(2026);
    for (let index = 0; index < 1000; index += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("accepts negative and large seeds", () => {
    expect(mulberry32(-5)()).toBeGreaterThanOrEqual(0);
    expect(mulberry32(2 ** 40)()).toBeLessThan(1);
  });
});

describe("shuffle", () => {
  const items = ["a", "b", "c", "d", "e", "f"];

  it("is deterministic for a seed and does not mutate the input", () => {
    const first = shuffle(items, mulberry32(7));
    const second = shuffle(items, mulberry32(7));
    expect(first).toEqual(second);
    expect(items).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("keeps every element exactly once", () => {
    expect([...shuffle(items, mulberry32(99))].sort()).toEqual(items);
  });

  it("produces more than one ordering across seeds", () => {
    const orders = new Set(
      Array.from({ length: 20 }, (_, seed) => shuffle(items, mulberry32(seed)).join("")),
    );
    expect(orders.size).toBeGreaterThan(5);
  });

  it("handles empty and single-element arrays", () => {
    expect(shuffle([], mulberry32(1))).toEqual([]);
    expect(shuffle(["x"], mulberry32(1))).toEqual(["x"]);
  });
});
