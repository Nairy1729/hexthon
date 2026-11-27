import { describe, expect, it } from "vitest";
import type { ExecutionResult } from "@/lib/db/schema";
import { sanitizeRunForCandidate, type StoredRun } from "./sanitize";

const HIDDEN_NAME_1 = "zq_hidden_capacity_one_eviction";
const HIDDEN_NAME_2 = "zq_hidden_touching_boundary";
const HIDDEN_EXPECTED = "EXPECTED_SECRET_7f3a";
const HIDDEN_ACTUAL = "ACTUAL_SECRET_91bc";
const HIDDEN_ARG = "ARG_SECRET_55de";
const HIDDEN_STDOUT = "STDOUT_SECRET_22aa";
const HIDDEN_STDERR = "STDERR_SECRET_80ff";

function result(overrides: Partial<ExecutionResult>): ExecutionResult {
  return {
    testCaseId: "id",
    name: "name",
    visibility: "public",
    weight: 1,
    status: "passed",
    passed: true,
    args: [],
    actual: null,
    expected: null,
    stdout: "",
    stderr: "",
    durationMs: 4,
    ...overrides,
  };
}

const run: StoredRun = {
  id: "run-1",
  createdAt: new Date("2026-11-27T10:00:00Z"),
  status: "completed",
  language: "python",
  turnIndex: 1,
  codeHash: "hash",
  durationMs: 412,
  results: [
    result({
      testCaseId: "p1",
      name: "public_basic",
      args: [[1, 2], 3],
      expected: { total: 3 },
      actual: { total: 3 },
      stdout: "debug line",
    }),
    result({
      testCaseId: "p2",
      name: "public_failing",
      status: "failed",
      passed: false,
      expected: [1],
      actual: [2],
      stderr: "public stderr",
    }),
    result({
      testCaseId: "h1",
      name: HIDDEN_NAME_1,
      visibility: "hidden",
      weight: 2,
      status: "failed",
      passed: false,
      args: [HIDDEN_ARG],
      expected: HIDDEN_EXPECTED,
      actual: HIDDEN_ACTUAL,
      stdout: HIDDEN_STDOUT,
      stderr: HIDDEN_STDERR,
      durationMs: 9,
    }),
    result({
      testCaseId: "h2",
      name: HIDDEN_NAME_2,
      visibility: "hidden",
      weight: 3,
      args: [HIDDEN_ARG],
      expected: HIDDEN_EXPECTED,
      actual: HIDDEN_EXPECTED,
      stdout: HIDDEN_STDOUT,
    }),
  ],
};

const context = {
  runNumber: 3,
  executor: { kind: "local", isolation: "process" } as const,
  queueWaitMs: 12,
};

describe("sanitizeRunForCandidate", () => {
  it("never includes hidden test names, args, expected, actual, stdout, or stderr", () => {
    const text = JSON.stringify(sanitizeRunForCandidate(run, context));
    for (const secret of [
      HIDDEN_NAME_1,
      HIDDEN_NAME_2,
      HIDDEN_EXPECTED,
      HIDDEN_ACTUAL,
      HIDDEN_ARG,
      HIDDEN_STDOUT,
      HIDDEN_STDERR,
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("reduces hidden tests to a numbered label, pass flag, status, and duration", () => {
    const dto = sanitizeRunForCandidate(run, context);
    const hidden = dto.results.filter((r) => r.visibility === "hidden");
    expect(hidden).toEqual([
      {
        testCaseId: "h1",
        label: "Hidden test 1",
        visibility: "hidden",
        passed: false,
        status: "failed",
        durationMs: 9,
      },
      {
        testCaseId: "h2",
        label: "Hidden test 2",
        visibility: "hidden",
        passed: true,
        status: "passed",
        durationMs: 4,
      },
    ]);
    for (const row of hidden) {
      expect(Object.keys(row).sort()).toEqual(
        ["durationMs", "label", "passed", "status", "testCaseId", "visibility"].sort(),
      );
    }
  });

  it("keeps full detail for public tests", () => {
    const dto = sanitizeRunForCandidate(run, context);
    expect(dto.results[0]).toEqual({
      testCaseId: "p1",
      name: "public_basic",
      visibility: "public",
      passed: true,
      status: "passed",
      durationMs: 4,
      args: [[1, 2], 3],
      expected: { total: 3 },
      actual: { total: 3 },
      stdout: "debug line",
      stderr: "",
    });
    expect(dto.results[1]).toMatchObject({ name: "public_failing", stderr: "public stderr" });
  });

  it("derives counts and the weighted score from the results", () => {
    const dto = sanitizeRunForCandidate(run, context);
    expect(dto).toMatchObject({
      runNumber: 3,
      passedCount: 2,
      totalCount: 4,
      publicPassed: 1,
      publicTotal: 2,
      hiddenPassed: 1,
      hiddenTotal: 2,
      durationMs: 412,
      queueWaitMs: 12,
      executor: { kind: "local", isolation: "process" },
      failure: null,
    });
    // Passed weight 1 + 3 of total 1 + 1 + 2 + 3 = 7.
    expect(dto.weightedScore).toBeCloseTo(4 / 7, 10);
  });

  it("returns the program failure for a failed run without leaking hidden data", () => {
    const failed: StoredRun = {
      ...run,
      status: "failed",
      results: [
        result({
          testCaseId: "p1",
          name: "public_basic",
          status: "error",
          passed: false,
          stderr: "  File \"solution.py\", line 12\nSyntaxError: invalid syntax\n",
        }),
        result({
          testCaseId: "h1",
          name: HIDDEN_NAME_1,
          visibility: "hidden",
          status: "error",
          passed: false,
          expected: HIDDEN_EXPECTED,
          stderr: "Skipped: SyntaxError: invalid syntax (line 12)",
        }),
      ],
    };
    const dto = sanitizeRunForCandidate(failed, context);
    expect(dto.failure?.title).toBe("SyntaxError: invalid syntax (line 12)");
    expect(dto.failure?.stderr).toContain("SyntaxError");
    const text = JSON.stringify(dto);
    expect(text).not.toContain(HIDDEN_NAME_1);
    expect(text).not.toContain(HIDDEN_EXPECTED);
    expect(text).not.toContain("Skipped:");
  });

  it("handles a run with no results yet", () => {
    const dto = sanitizeRunForCandidate(
      { ...run, status: "queued", results: [], durationMs: 0 },
      { ...context, queueWaitMs: null },
    );
    expect(dto.results).toEqual([]);
    expect(dto.totalCount).toBe(0);
    expect(dto.weightedScore).toBe(0);
    expect(dto.queueWaitMs).toBeNull();
  });
});


describe("sanitizeRunForCandidate: reconciled and hashed runs", () => {
  it("shows an interrupted run as a failure and keeps the code hash", () => {
    const interrupted: StoredRun = { ...run, status: "failed", results: [] };
    const dto = sanitizeRunForCandidate(interrupted, context);
    expect(dto.failure).toEqual({
      title: "Interrupted by server restart",
      stderr: "Interrupted by server restart",
    });
    expect(dto.totalCount).toBe(0);
    expect(dto.codeHash).toBe("hash");
  });

  it("flags the post-injection baseline and defaults to false", () => {
    expect(sanitizeRunForCandidate(run, context).isInjectionBaseline).toBe(false);
    const baseline: StoredRun = { ...run, isInjectionBaseline: true };
    expect(sanitizeRunForCandidate(baseline, context).isInjectionBaseline).toBe(true);
  });
});
