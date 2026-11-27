import { describe, expect, it } from "vitest";
import { estimateCostUsd } from "./pricing";

describe("estimateCostUsd", () => {
  it("prices input and output tokens per million", () => {
    expect(estimateCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBeCloseTo(
      0.75,
      10,
    );
    expect(estimateCostUsd("claude-3-5-haiku-latest", 1000, 500)).toBeCloseTo(
      0.0028,
      10,
    );
  });

  it("bills cached prompt tokens at the cached rate", () => {
    // 1,000 prompt tokens, 600 of them cached, 200 completion.
    const cost = estimateCostUsd("gpt-4o-mini", 1000, 200, 600);
    expect(cost).toBeCloseTo((400 * 0.15 + 600 * 0.075 + 200 * 0.6) / 1e6, 12);
    expect(cost).toBeLessThan(estimateCostUsd("gpt-4o-mini", 1000, 200, 0));
  });

  it("never treats more tokens as cached than were sent", () => {
    expect(estimateCostUsd("gpt-4o-mini", 100, 0, 5000)).toBeCloseTo(
      (100 * 0.075) / 1e6,
      12,
    );
  });

  it("prices the mock at gpt-4o-mini rates and returns 0 for unknown models", () => {
    expect(estimateCostUsd("verdict-mock", 5000, 5000)).toBe(
      estimateCostUsd("gpt-4o-mini", 5000, 5000),
    );
    expect(estimateCostUsd("unknown-model", 5000, 5000)).toBe(0);
  });
});
