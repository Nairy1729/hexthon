import { describe, expect, it } from "vitest";
import type { ExecutionResult } from "@/lib/db/schema";
import {
  defectFixedLabel,
  failingSummaryFromResults,
  secondsBetween,
  summarizeBaseline,
  type DebugStateDto,
} from "./debug-summary";

function result(
  name: string,
  visibility: "public" | "hidden",
  passed: boolean,
): ExecutionResult {
  return {
    testCaseId: name,
    name,
    visibility,
    weight: 1,
    args: [[1, 2]],
    status: passed ? "passed" : "failed",
    passed,
    actual: 1,
    expected: 2,
    stdout: "",
    stderr: "",
    durationMs: 3,
  };
}

const results = [
  result("p1", "public", true),
  result("p2", "public", false),
  result("p3", "public", true),
  result("h1", "hidden", false),
  result("h2", "hidden", false),
  result("h3", "hidden", true),
];

describe("summarizeBaseline", () => {
  it("counts failures per visibility", () => {
    expect(summarizeBaseline(results)).toEqual({
      failed: 3,
      total: 6,
      publicFailed: 1,
      hiddenFailed: 2,
    });
  });
});

describe("failingSummaryFromResults", () => {
  it("lists public failing names and only counts hidden failures", () => {
    const summary = failingSummaryFromResults(results);
    expect(summary).toEqual({
      passedCount: 3,
      totalCount: 6,
      publicFailing: ["p2"],
      hiddenFailing: 2,
    });
    expect(JSON.stringify(summary)).not.toContain("h1");
  });
});

describe("defectFixedLabel", () => {
  const base: DebugStateDto = {
    injectedAt: "2026-11-27T10:00:00Z",
    debugStartedAt: null,
    debugResolvedAt: null,
    baseline: null,
    debugTurns: 0,
    debugRuns: 0,
  };

  it("reports Not attempted, No, and Yes", () => {
    expect(defectFixedLabel(null)).toBe("Not attempted");
    expect(defectFixedLabel(base)).toBe("No");
    expect(defectFixedLabel({ ...base, debugResolvedAt: "2026-11-27T10:05:00Z" })).toBe("Yes");
  });
});

describe("secondsBetween", () => {
  it("floors and never goes negative", () => {
    expect(secondsBetween(new Date(0), new Date(4999))).toBe(4);
    expect(secondsBetween(new Date(5000), new Date(0))).toBe(0);
  });
});
