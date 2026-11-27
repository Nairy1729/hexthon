import { describe, expect, it } from "vitest";
import { isLockPhase, lockReasonFor } from "./locks";

const cutoff = new Date("2026-11-27T10:06:00Z");

describe("lockReasonFor", () => {
  it("locks entries strictly before the cutoff during bug_injected and debugging", () => {
    const before = new Date("2026-11-27T10:05:59Z");
    expect(lockReasonFor(before, { phase: "bug_injected", cutoff })).toBe("pre_injection");
    expect(lockReasonFor(before, { phase: "debugging", cutoff })).toBe("pre_injection");
  });

  it("does not lock the entry at the cutoff or after it", () => {
    expect(lockReasonFor(cutoff, { phase: "debugging", cutoff })).toBeNull();
    expect(lockReasonFor(new Date("2026-11-27T10:07:00Z"), { phase: "debugging", cutoff })).toBeNull();
  });

  it("does not lock without a cutoff or outside the debugging phases", () => {
    const before = new Date("2026-11-27T10:00:00Z");
    expect(lockReasonFor(before, { phase: "debugging", cutoff: null })).toBeNull();
    expect(lockReasonFor(before, { phase: "tests_passing", cutoff })).toBeNull();
    expect(lockReasonFor(before, { phase: "submitted", cutoff })).toBeNull();
    expect(lockReasonFor(before, null)).toBeNull();
  });

  it("names the locked phases", () => {
    expect(isLockPhase("bug_injected")).toBe(true);
    expect(isLockPhase("debugging")).toBe(true);
    expect(isLockPhase("generating")).toBe(false);
  });
});
