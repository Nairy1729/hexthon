import { describe, expect, it } from "vitest";
import { briefingLimiter, createRateLimiter, recomputeLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows one call per key every interval", () => {
    const limiter = createRateLimiter(2000);
    expect(limiter.allow("a", 1000)).toBe(true);
    expect(limiter.allow("a", 2999)).toBe(false);
    expect(limiter.allow("a", 3000)).toBe(true);
  });

  it("limits sessions independently", () => {
    const limiter = createRateLimiter(2000);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("b", 1)).toBe(true);
    expect(limiter.allow("a", 2)).toBe(false);
  });

  it("does not extend the window on a rejected call", () => {
    const limiter = createRateLimiter(2000);
    limiter.allow("a", 0);
    limiter.allow("a", 1500);
    expect(limiter.allow("a", 2000)).toBe(true);
  });

  it("exports singleton limiters for briefing and recompute", () => {
    expect(briefingLimiter).toBeDefined();
    expect(recomputeLimiter).toBeDefined();
    expect(typeof briefingLimiter.allow).toBe("function");
    expect(typeof recomputeLimiter.allow).toBe("function");
  });
});
