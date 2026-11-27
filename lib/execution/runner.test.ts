import { describe, expect, it, vi } from "vitest";
import { RESULT_MARKER } from "./harness";
import {
  BREAKER_SKIP_NOTE,
  DEFAULT_TEST_TIMEOUT_MS,
  failureFromResults,
  RUN_CONCURRENCY,
  runTests,
  type RunnerTestCase,
} from "./runner";
import type { Executor, RunInput, RunResult } from "./types";

const PY_CODE = "def add(a, b):\n    return a + b\n";

function result(overrides: Partial<RunResult> = {}): RunResult {
  return { stdout: "", stderr: "", exitCode: 0, durationMs: 5, timedOut: false, ...overrides };
}

function ok(value: unknown, durationMs = 5): RunResult {
  return result({ stdout: `${RESULT_MARKER}${JSON.stringify(value)}\n`, durationMs });
}

function fakeExecutor(handler: (input: RunInput, call: number) => RunResult) {
  const calls: RunInput[] = [];
  const executor: Executor = {
    run: async (input) => {
      calls.push(input);
      return handler(input, calls.length - 1);
    },
  };
  return { executor, calls };
}

function tests(spec: Array<[string, "public" | "hidden", number, number[], number]>): RunnerTestCase[] {
  return spec.map(([name, visibility, weight, args, expected], index) => ({
    id: `t${index}`,
    name,
    visibility,
    weight,
    args,
    expected,
  }));
}

const EIGHT = tests([
  ["p1", "public", 1, [1, 2], 3],
  ["p2", "public", 1, [2, 2], 4],
  ["p3", "public", 1, [3, 3], 6],
  ["h1", "hidden", 2, [4, 4], 8],
  ["h2", "hidden", 2, [5, 5], 10],
  ["h3", "hidden", 2, [6, 6], 12],
  ["h4", "hidden", 2, [7, 7], 14],
  ["h5", "hidden", 3, [8, 8], 16],
]);

function sum(input: RunInput): number {
  const { args } = JSON.parse(input.stdin) as { args: number[] };
  return (args[0] ?? 0) + (args[1] ?? 0);
}

/** The first argument identifies a test: EIGHT uses 1..8, TWELVE uses 0..11. */
function firstArg(input: RunInput): number {
  const { args } = JSON.parse(input.stdin) as { args: number[] };
  return args[0] ?? 0;
}

describe("runTests", () => {
  it("reports all tests passing with a full weighted score", async () => {
    const { executor } = fakeExecutor((input) => ok(sum(input)));
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.status).toBe("completed");
    expect(run.failure).toBeNull();
    expect(run.passedCount).toBe(8);
    expect(run.totalCount).toBe(8);
    expect(run.publicPassed).toBe(3);
    expect(run.publicTotal).toBe(3);
    expect(run.hiddenPassed).toBe(5);
    expect(run.hiddenTotal).toBe(5);
    expect(run.weightedScore).toBe(1);
    expect(run.results.every((r) => r.status === "passed" && r.passed)).toBe(true);
  });

  it("runs every test in its own process with its own stdin", async () => {
    const { executor, calls } = fakeExecutor((input) => ok(sum(input)));
    await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
      perTestTimeoutMs: 1234,
    });
    expect(calls).toHaveLength(8);
    expect(new Set(calls.map((call) => call.stdin)).size).toBe(8);
    expect(calls.every((call) => call.timeoutMs === 1234)).toBe(true);
    expect(DEFAULT_TEST_TIMEOUT_MS).toBe(5000);
    expect(calls[0]?.program).toContain("def add");
    expect(calls[0]?.stdin).toBe(JSON.stringify({ args: [1, 2] }));
  });

  it("marks one failing hidden test and keeps the others passing", async () => {
    const { executor } = fakeExecutor((input) => {
      const value = sum(input);
      return ok(value === 10 ? 11 : value);
    });
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.status).toBe("completed");
    expect(run.passedCount).toBe(7);
    expect(run.publicPassed).toBe(3);
    expect(run.hiddenPassed).toBe(4);
    const failed = run.results.find((r) => !r.passed);
    expect(failed).toMatchObject({
      name: "h2",
      visibility: "hidden",
      status: "failed",
      actual: 11,
      expected: 10,
    });
    // h2 has weight 2 of 14 total.
    expect(run.weightedScore).toBeCloseTo(12 / 14, 10);
  });

  it("short-circuits when the entry function is missing", async () => {
    const { executor, calls } = fakeExecutor(() =>
      result({
        stderr:
          "Traceback (most recent call last):\n  File \"main.py\", line 9, in <module>\nNameError: name 'add' is not defined\n",
        exitCode: 1,
      }),
    );
    const run = await runTests({
      language: "python",
      code: "def plus(a, b):\n    return a + b\n",
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(calls).toHaveLength(1);
    expect(run.status).toBe("failed");
    expect(run.failure).toMatchObject({
      kind: "missing_entry",
      title: "Entry function add not found",
    });
    expect(run.totalCount).toBe(8);
    expect(run.passedCount).toBe(0);
    expect(run.results.every((r) => r.status === "error")).toBe(true);
    expect(run.results[1]?.stderr).toBe("Skipped: Entry function add not found");
    expect(run.weightedScore).toBe(0);
  });

  it("does not short-circuit a NameError when the entry function exists", async () => {
    const { executor, calls } = fakeExecutor((input, call) =>
      call === 0
        ? result({ stderr: "NameError: name 'helper' is not defined\n", exitCode: 1 })
        : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(calls).toHaveLength(8);
    expect(run.status).toBe("completed");
    expect(run.failure).toBeNull();
    expect(run.results[0]?.status).toBe("error");
    expect(run.passedCount).toBe(7);
  });

  it("treats a syntax error as a program failure and reports the line", async () => {
    const { executor, calls } = fakeExecutor(() =>
      result({
        stderr:
          "  File \"C:\\Users\\x\\AppData\\Local\\Temp\\verdict-0f4b7c1e-5d1a-4a53-9e0d-2c7a9b6d3e10\\main.py\", line 12\n    def add(a b):\n              ^\nSyntaxError: invalid syntax\n",
        exitCode: 1,
      }),
    );
    const run = await runTests({
      language: "python",
      code: "def add(a b):\n    return a + b\n",
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(calls).toHaveLength(1);
    expect(run.status).toBe("failed");
    expect(run.failure?.kind).toBe("syntax");
    expect(run.failure?.title).toBe("SyntaxError: invalid syntax (line 12)");
    expect(run.failure?.stderr).toContain("solution.py");
    expect(run.failure?.stderr).not.toContain("verdict-0f4b");
    expect(run.passedCount).toBe(0);
  });

  it("detects a JavaScript entry function with const and function forms", async () => {
    const stderr = "ReferenceError: add is not defined\n";
    for (const code of ["const sub = (a, b) => a - b;\n", "function sub(a, b) { return a - b; }\n"]) {
      const { executor } = fakeExecutor(() => result({ stderr, exitCode: 1 }));
      const run = await runTests({
        language: "javascript",
        code,
        entryName: "add",
        testCases: EIGHT,
        executor,
      });
      expect(run.failure?.kind).toBe("missing_entry");
    }
    const { executor, calls } = fakeExecutor(() => result({ stderr, exitCode: 1 }));
    const run = await runTests({
      language: "javascript",
      code: "const add = (a, b) => a + helper(b);\n",
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.failure).toBeNull();
    expect(calls).toHaveLength(8);
  });

  it("maps a timed-out process to timed_out and not passed", async () => {
    // h1 (first argument 4) hangs on every attempt.
    const { executor } = fakeExecutor((input) =>
      firstArg(input) === 4 ? result({ timedOut: true, exitCode: null, durationMs: 3000 }) : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.results[3]).toMatchObject({
      status: "timed_out",
      passed: false,
      durationMs: 3000,
      attempts: 2,
    });
    expect(run.passedCount).toBe(7);
    expect(run.status).toBe("completed");
  });

  it("reports a timed_out run when every test times out", async () => {
    const { executor } = fakeExecutor(() => result({ timedOut: true, exitCode: null }));
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.status).toBe("timed_out");
    expect(run.failure).toBeNull();
    expect(run.passedCount).toBe(0);
  });

  it("marks a runtime error with stderr as error", async () => {
    const { executor } = fakeExecutor((input, call) =>
      call === 4
        ? result({ stderr: "ZeroDivisionError: division by zero\n", exitCode: 1 })
        : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.results[4]).toMatchObject({ status: "error", passed: false, actual: null });
    expect(run.results[4]?.stderr).toContain("ZeroDivisionError");
    expect(run.status).toBe("completed");
  });

  it("computes the weighted score from passed weights", async () => {
    // Fail only the weight-3 hidden test: 11 of 14 points pass.
    const { executor } = fakeExecutor((input) => {
      const value = sum(input);
      return ok(value === 16 ? 0 : value);
    });
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.weightedScore).toBeCloseTo(11 / 14, 10);
    expect(run.passedCount).toBe(7);
  });

  it("returns a zero score for an empty test list", async () => {
    const { executor } = fakeExecutor(() => ok(0));
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: [],
      executor,
    });
    expect(run.totalCount).toBe(0);
    expect(run.weightedScore).toBe(0);
    expect(run.status).toBe("completed");
  });

  it("propagates executor errors", async () => {
    const executor: Executor = {
      run: async () => {
        throw new Error("boom");
      },
    };
    await expect(
      runTests({ language: "python", code: PY_CODE, entryName: "add", testCases: EIGHT, executor }),
    ).rejects.toThrow("boom");
  });
});

describe("failureFromResults", () => {
  it("rebuilds the failure from stored results", async () => {
    const { executor } = fakeExecutor(() =>
      result({ stderr: "NameError: name 'add' is not defined\n", exitCode: 1 }),
    );
    const run = await runTests({
      language: "python",
      code: "x = 1\n",
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(failureFromResults("python", run.results)).toMatchObject({
      kind: "missing_entry",
      title: "Entry function add not found",
    });
  });
});

const timedOut = () => result({ timedOut: true, exitCode: null, durationMs: 3000 });

/** An executor whose calls finish after `delayMs(call)`, tracking concurrency. */
function slowExecutor(
  handler: (input: RunInput, call: number) => RunResult,
  delayMs: (call: number) => number,
) {
  let calls = 0;
  let active = 0;
  const stats = { maxActive: 0, started: [] as number[] };
  const executor: Executor = {
    run: async (input) => {
      const call = calls;
      calls += 1;
      stats.started.push(call);
      active += 1;
      stats.maxActive = Math.max(stats.maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, delayMs(call)));
      active -= 1;
      return handler(input, call);
    },
  };
  return { executor, stats };
}

const TWELVE = tests(
  Array.from({ length: 12 }, (_, index): [string, "public" | "hidden", number, number[], number] => [
    `t${index}`,
    index < 4 ? "public" : "hidden",
    1,
    [index, 1],
    index + 1,
  ]),
);

describe("runTests concurrency", () => {
  it("runs at most 4 tests at once and keeps results in test order", async () => {
    // Later tests finish first, so completion order is the reverse of test order.
    const { executor, stats } = slowExecutor(
      (input) => ok(sum(input)),
      (call) => (call === 0 ? 1 : Math.max(1, 40 - call * 3)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: TWELVE,
      executor,
    });
    expect(RUN_CONCURRENCY).toBe(4);
    expect(stats.maxActive).toBeLessThanOrEqual(4);
    expect(stats.maxActive).toBeGreaterThan(1);
    expect(run.results.map((r) => r.name)).toEqual(TWELVE.map((t) => t.name));
    expect(run.results.map((r) => r.testCaseId)).toEqual(TWELVE.map((t) => t.id));
    expect(run.passedCount).toBe(12);
    expect(run.status).toBe("completed");
  });

  it("runs the first test alone before starting the rest", async () => {
    const { executor, stats } = slowExecutor(
      (input) => ok(sum(input)),
      () => 5,
    );
    await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: TWELVE,
      executor,
    });
    expect(stats.started[0]).toBe(0);
    expect(stats.started).toHaveLength(12);
  });

  it("honours a lower concurrency", async () => {
    const { executor, stats } = slowExecutor(
      (input) => ok(sum(input)),
      () => 3,
    );
    await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: TWELVE,
      executor,
      concurrency: 1,
    });
    expect(stats.maxActive).toBe(1);
  });

  it("rejects when a test throws while others are in flight", async () => {
    const { executor } = slowExecutor(
      (input, call) => {
        if (call === 3) throw new Error("executor down");
        return ok(sum(input));
      },
      () => 2,
    );
    await expect(
      runTests({
        language: "python",
        code: PY_CODE,
        entryName: "add",
        testCases: TWELVE,
        executor,
      }),
    ).rejects.toThrow("executor down");
  });
});

describe("runTests retry", () => {
  it("retries a timed-out test once and records the rescue", async () => {
    const seen = new Map<string, number>();
    const { executor, calls } = fakeExecutor((input) => {
      const count = (seen.get(input.stdin) ?? 0) + 1;
      seen.set(input.stdin, count);
      // h2 (first argument 5) times out on its first attempt only.
      return firstArg(input) === 5 && count === 1 ? timedOut() : ok(sum(input));
    });
    const rescued: Array<{ testName: string; timeoutMs: number; status: string }> = [];
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
      onRetryRescued: (info) => rescued.push(info),
    });
    expect(calls).toHaveLength(9);
    expect(calls.every((call) => call.timeoutMs === 5000)).toBe(true);
    expect(run.passedCount).toBe(8);
    expect(run.status).toBe("completed");
    expect(run.results[4]).toMatchObject({ name: "h2", status: "passed", attempts: 2 });
    expect(run.results.filter((r) => r.attempts !== undefined)).toHaveLength(1);
    expect(rescued).toEqual([{ testName: "h2", timeoutMs: 5000, status: "passed" }]);
  });

  it("warns through console.warn by default when a retry rescues a test", async () => {
    const seen = new Set<string>();
    const { executor } = fakeExecutor((input) => {
      const first = !seen.has(input.stdin);
      seen.add(input.stdin);
      return firstArg(input) === 2 && first ? timedOut() : ok(sum(input));
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await runTests({
        language: "python",
        code: PY_CODE,
        entryName: "add",
        testCases: EIGHT,
        executor,
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('retry rescued test "p2"');
    } finally {
      warn.mockRestore();
    }
  });

  it("runs a test that times out twice exactly twice, not three times", async () => {
    const { executor, calls } = fakeExecutor((input) =>
      firstArg(input) === 4 ? timedOut() : ok(sum(input)),
    );
    const rescued: unknown[] = [];
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
      onRetryRescued: (info) => rescued.push(info),
    });
    expect(calls.filter((call) => firstArg(call) === 4)).toHaveLength(2);
    expect(calls).toHaveLength(9);
    expect(run.results[3]).toMatchObject({ status: "timed_out", attempts: 2 });
    expect(rescued).toHaveLength(0);
    expect(run.passedCount).toBe(7);
  });

  it("retries the first test, which runs alone before the pool", async () => {
    const seen = new Set<string>();
    const { executor, calls } = fakeExecutor((input) => {
      const first = !seen.has(input.stdin);
      seen.add(input.stdin);
      return firstArg(input) === 1 && first ? timedOut() : ok(sum(input));
    });
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
      onRetryRescued: () => undefined,
    });
    expect(calls).toHaveLength(9);
    expect(run.results[0]).toMatchObject({ status: "passed", attempts: 2 });
    expect(run.passedCount).toBe(8);
  });

  it("does not retry a failed or errored test", async () => {
    const { executor, calls } = fakeExecutor((input) =>
      firstArg(input) === 3 ? ok(-1) : firstArg(input) === 5 ? result({ stderr: "boom\n", exitCode: 1 }) : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(calls).toHaveLength(8);
    expect(run.results.some((r) => r.attempts !== undefined)).toBe(false);
  });

  it("does not retry a timeout that lands after the breaker tripped", async () => {
    // Tests 1-3 hang quickly and are retried, which trips the breaker. Test 4
    // hangs slowly: its first timeout arrives after the trip, so no retry.
    const { executor, stats } = slowExecutor(
      (input) => (firstArg(input) >= 2 && firstArg(input) <= 5 ? timedOut() : ok(sum(input))),
      (call) => (call === 4 ? 60 : 1),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.results.slice(1, 4).every((r) => r.status === "timed_out" && r.attempts === 2)).toBe(true);
    expect(run.results[4]).toMatchObject({ status: "timed_out" });
    expect(run.results[4]?.attempts).toBeUndefined();
    // probe, test 1, tests 2-3 with a retry each, test 4 once.
    expect(stats.started).toHaveLength(8);
    expect(run.results.slice(5).every((r) => r.stderr === BREAKER_SKIP_NOTE)).toBe(true);
  });
});

describe("runTests timeout circuit breaker", () => {
  it("a genuine infinite loop trips after 3 tests that timed out twice, and spawns no more", async () => {
    const { executor, calls } = fakeExecutor(() => timedOut());
    const run = await runTests({
      language: "python",
      code: "def add(a, b):\n    while True:\n        pass\n",
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    // 3 counted results, each after its single retry: 6 executor calls.
    expect(calls).toHaveLength(6);
    expect(run.totalCount).toBe(8);
    expect(
      run.results
        .slice(0, 3)
        .every((r) => r.status === "timed_out" && r.durationMs === 3000 && r.attempts === 2),
    ).toBe(true);
    for (const skipped of run.results.slice(3)) {
      expect(skipped).toMatchObject({
        status: "timed_out",
        passed: false,
        stderr: BREAKER_SKIP_NOTE,
        durationMs: 0,
      });
      expect(skipped.attempts).toBeUndefined();
    }
    expect(BREAKER_SKIP_NOTE).toBe("Skipped: previous tests exceeded the time limit");
    expect(run.status).toBe("timed_out");
    expect(run.failure).toBeNull();
    expect(run.passedCount).toBe(0);
    expect(run.weightedScore).toBe(0);
  });

  it("trips at 3 even when the timeouts start after passing tests", async () => {
    // Tests 2 and later hang on every attempt.
    const { executor, calls } = fakeExecutor((input) =>
      firstArg(input) >= 3 ? timedOut() : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    // Tests 2, 3, 4 time out twice. Test 5 was already running when the streak
    // reached 3, so it finishes; tests 6 and 7 are never spawned.
    expect(run.results.map((r) => r.status)).toEqual([
      "passed",
      "passed",
      "timed_out",
      "timed_out",
      "timed_out",
      "timed_out",
      "timed_out",
      "timed_out",
    ]);
    expect(run.results.slice(6).every((r) => r.stderr === BREAKER_SKIP_NOTE)).toBe(true);
    expect(run.results.slice(2, 6).every((r) => r.durationMs === 3000)).toBe(true);
    expect(calls.some((call) => firstArg(call) >= 7)).toBe(false);
    expect(run.passedCount).toBe(2);
    expect(run.status).toBe("completed");
  });

  it("does not trip on 2 consecutive timeouts", async () => {
    const { executor } = fakeExecutor((input) =>
      firstArg(input) <= 2 ? timedOut() : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.results.filter((r) => r.stderr === BREAKER_SKIP_NOTE)).toHaveLength(0);
    expect(run.results.slice(2).every((r) => r.status === "passed")).toBe(true);
    expect(run.passedCount).toBe(6);
    expect(run.status).toBe("completed");
  });

  it("does not trip when timeouts are not consecutive", async () => {
    // Tests 0, 2, 4, 6 hang; the passing tests between them reset the streak.
    const { executor, calls } = fakeExecutor((input) =>
      firstArg(input) % 2 === 1 ? timedOut() : ok(sum(input)),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(calls).toHaveLength(12);
    expect(run.passedCount).toBe(4);
    expect(run.results.filter((r) => r.stderr === BREAKER_SKIP_NOTE)).toHaveLength(0);
  });

  it("counts consecutive timeouts in test order, not completion order", async () => {
    // Test 2 is slow and finishes last; 1 and 3 time out quickly around it.
    const { executor } = slowExecutor(
      (input) => (firstArg(input) === 0 || firstArg(input) === 2 ? ok(sum(input)) : timedOut()),
      (call) => (call === 2 ? 30 : 2),
    );
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: TWELVE,
      executor,
    });
    expect(run.results[2]?.status).toBe("passed");
    expect(run.results.map((r) => r.name)).toEqual(TWELVE.map((t) => t.name));
  });

  it("holds back tests while a timeout streak could still trip the breaker", async () => {
    // Every test hangs. Without the hold, a freed slot would start test 5 or
    // later before the third timeout is counted.
    const { executor, stats } = slowExecutor(() => timedOut(), (call) => (call === 0 ? 1 : 10));
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: TWELVE,
      executor,
    });
    // Tests 0, 1, 2 with two attempts each: nothing else starts.
    expect(stats.started).toHaveLength(6);
    expect(run.results.filter((r) => r.stderr === BREAKER_SKIP_NOTE)).toHaveLength(9);
    expect(run.status).toBe("timed_out");
  });

  it("is not mistaken for a program failure when rebuilt from stored results", async () => {
    const { executor } = fakeExecutor(() => timedOut());
    const run = await runTests({
      language: "python",
      code: PY_CODE,
      entryName: "add",
      testCases: EIGHT,
      executor,
    });
    expect(run.failure).toBeNull();
    expect(run.results.some((r) => r.status === "error")).toBe(false);
  });
});