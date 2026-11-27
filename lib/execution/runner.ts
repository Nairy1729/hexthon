import type { ExecutionResult, JsonValue } from "@/lib/db/schema";
import { deepEqualJson } from "./compare";
import { buildProgram, parseResult, type ExecutionLanguage } from "./harness";
import type { Executor } from "./types";

export type RunnerTestCase = {
  id: string;
  name: string;
  visibility: "public" | "hidden";
  weight: number;
  args: JsonValue[];
  expected: JsonValue;
};

export type ProgramFailure = {
  kind: "syntax" | "missing_entry";
  /** One line for an alert title, e.g. `SyntaxError: invalid syntax (line 12)`. */
  title: string;
  /** The full stderr of the first test, with temp paths replaced. */
  stderr: string;
};

export type RunnerStatus = "completed" | "failed" | "timed_out";

export type RunnerOutput = {
  results: ExecutionResult[];
  passedCount: number;
  totalCount: number;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  /** Sum of weights of passed tests divided by the sum of all weights, 0 to 1. */
  weightedScore: number;
  durationMs: number;
  /**
   * `failed`: the program itself could not run (syntax error, entry function
   * missing). `timed_out`: every test hit the time limit. Otherwise `completed`,
   * including runs where individual tests fail, error, or time out.
   */
  status: RunnerStatus;
  failure: ProgramFailure | null;
};

export type RunTestsInput = {
  language: ExecutionLanguage;
  code: string;
  entryName: string;
  testCases: RunnerTestCase[];
  executor: Executor;
  /** Time limit for one attempt of one test. Defaults to `DEFAULT_TEST_TIMEOUT_MS`. */
  perTestTimeoutMs?: number;
  /** Tests running at once after the first one. Defaults to 4. */
  concurrency?: number;
  /** Called when a retry turned a timed-out test into a finished one. Defaults to `console.warn`. */
  onRetryRescued?: (info: RetryRescuedInfo) => void;
};

export type RetryRescuedInfo = {
  testName: string;
  timeoutMs: number;
  /** The result of the second attempt. */
  status: ExecutionResult["status"];
};

export const DEFAULT_TEST_TIMEOUT_MS = 5000;
export const RUN_CONCURRENCY = 4;
/** Consecutive timed-out tests, in order, that stop the run from starting more. */
export const TIMEOUT_BREAKER_THRESHOLD = 3;
export const BREAKER_SKIP_NOTE = "Skipped: previous tests exceeded the time limit";

/**
 * Runs the tests at `slots[1..]` with at most `concurrency` in flight, writing
 * each result to its own slot so the output stays in test order.
 *
 * Circuit breaker: once `threshold` timed-out results are consecutive in test
 * order, no further test is started. Tests already running finish normally.
 * While a timeout streak could still reach the threshold, new tests are held
 * back so a run of infinite loops does not start more than it must.
 */
async function runPool(input: {
  slots: Array<ExecutionResult | undefined>;
  concurrency: number;
  threshold: number;
  /** `breakerOpen()` is false once the circuit breaker has tripped. */
  run: (index: number, breakerOpen: () => boolean) => Promise<ExecutionResult>;
}): Promise<void> {
  const { slots, threshold } = input;
  const concurrency = Math.max(1, Math.floor(input.concurrency));
  const count = slots.length;
  let next = 1;
  let inFlight = 0;
  let tripped = false;
  // Results [0, accounted) are in order; `streak` is the timeout run at its end.
  let accounted = 0;
  let streak = 0;

  const account = () => {
    for (;;) {
      const slot = slots[accounted];
      if (accounted >= count || slot === undefined) return;
      streak = slot.status === "timed_out" ? streak + 1 : 0;
      accounted += 1;
      if (streak >= threshold) tripped = true;
    }
  };

  const shouldHold = () =>
    inFlight > 0 && streak > 0 && streak + (next - accounted) >= threshold;

  await new Promise<void>((resolve, reject) => {
    let failed = false;
    const pump = () => {
      if (failed) return;
      while (!tripped && next < count && inFlight < concurrency && !shouldHold()) {
        const index = next;
        next += 1;
        inFlight += 1;
        input.run(index, () => !tripped).then(
          (result) => {
            slots[index] = result;
            inFlight -= 1;
            account();
            pump();
          },
          (error: unknown) => {
            failed = true;
            reject(error);
          },
        );
      }
      if (inFlight === 0 && (tripped || next >= count)) resolve();
    };
    account();
    pump();
  });
}

const SYNTAX_PATTERN = /SyntaxError|IndentationError|TabError/;
const MISSING_NAME_PATTERN = /is not defined|has no attribute/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function entryDefined(language: ExecutionLanguage, code: string, entry: string): boolean {
  const name = escapeRegExp(entry);
  const pattern =
    language === "python"
      ? new RegExp(`(^|\\n)\\s*(async\\s+)?def\\s+${name}\\s*\\(|(^|\\n)${name}\\s*=`)
      : new RegExp(
          `function\\s*\\*?\\s*${name}\\s*\\(|(const|let|var)\\s+${name}\\s*=|(^|\\n)\\s*${name}\\s*=`,
        );
  return pattern.test(code);
}

/** Temp-dir paths from the local executor become `solution.py` / `solution.js`. */
function cleanStderr(stderr: string): string {
  return stderr.replace(
    /[^\s"'()]*verdict-[0-9a-f-]{36}[\\/]main\.(py|js)/g,
    "solution.$1",
  );
}

function firstErrorLine(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const errorLine = [...lines]
    .reverse()
    .find((line) => /^[A-Za-z_.]*(Error|Exception)\b/.test(line));
  return errorLine ?? lines[0] ?? "Program failed to run";
}

function errorLineNumber(language: ExecutionLanguage, stderr: string): number | null {
  const match =
    language === "python"
      ? /File "[^"]*", line (\d+)/.exec(stderr)
      : /solution\.js:(\d+)/.exec(stderr);
  return match?.[1] ? Number(match[1]) : null;
}

function describeFailure(
  language: ExecutionLanguage,
  stderr: string,
): string {
  const line = firstErrorLine(stderr);
  const number = errorLineNumber(language, stderr);
  return number !== null && !/\(line \d+\)/.test(line)
    ? `${line} (line ${number})`
    : line;
}

const SKIPPED_PREFIX = "Skipped: ";

/**
 * Rebuilds the program failure from stored results, which hold no separate
 * failure column. The first test keeps the full stderr; skipped tests carry
 * the one-line title.
 */
export function failureFromResults(
  language: ExecutionLanguage,
  results: ExecutionResult[],
): ProgramFailure | null {
  const first = results[0];
  if (!first) return null;
  // Tests skipped by the timeout breaker are `timed_out`, not part of a program failure.
  const skipped = results.find(
    (result) => result.status === "error" && result.stderr.startsWith(SKIPPED_PREFIX),
  );
  if (skipped) {
    const title = skipped.stderr.slice(SKIPPED_PREFIX.length);
    return {
      kind: title.startsWith("Entry function ") ? "missing_entry" : "syntax",
      title,
      stderr: first.stderr,
    };
  }
  return {
    kind: SYNTAX_PATTERN.test(first.stderr) ? "syntax" : "missing_entry",
    title: describeFailure(language, first.stderr),
    stderr: first.stderr,
  };
}

export async function runTests(input: RunTestsInput): Promise<RunnerOutput> {
  const { language, code, entryName, testCases, executor } = input;
  const timeoutMs = input.perTestTimeoutMs ?? DEFAULT_TEST_TIMEOUT_MS;
  const onRetryRescued =
    input.onRetryRescued ??
    ((info: RetryRescuedInfo) =>
      console.warn(
        `runner: retry rescued test "${info.testName}" (attempt 1 timed out after ${info.timeoutMs} ms, attempt 2 ${info.status}). The machine may be under load.`,
      ));
  const startedAt = Date.now();
  const program = buildProgram(language, code, entryName);

  /** A fresh process per test: no state carries over between cases. */
  const attempt = async (test: RunnerTestCase): Promise<ExecutionResult> => {
    const run = await executor.run({
      language,
      program,
      stdin: JSON.stringify({ args: test.args }),
      timeoutMs,
    });
    const stderr = cleanStderr(run.stderr);
    const parsed = parseResult(run.stdout);

    let status: ExecutionResult["status"];
    let passed = false;
    if (run.timedOut) {
      status = "timed_out";
    } else if (parsed.ok) {
      passed = deepEqualJson(parsed.value, test.expected);
      status = passed ? "passed" : "failed";
    } else if (stderr.trim().length > 0 || (run.exitCode !== null && run.exitCode !== 0)) {
      status = "error";
    } else {
      status = "failed";
    }

    return {
      testCaseId: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      args: test.args,
      status,
      passed,
      actual: parsed.ok ? (parsed.value as JsonValue) : null,
      expected: test.expected,
      stdout: run.stdout,
      stderr,
      durationMs: run.durationMs,
    };
  };

  /**
   * One timed-out test is retried once while the breaker is still open: a
   * loaded machine can time out a healthy test. The retried result is what
   * the breaker counts, so a real infinite loop still trips it after 3
   * consecutive tests that timed out twice.
   */
  const runOne = async (
    test: RunnerTestCase,
    breakerOpen: () => boolean = () => true,
  ): Promise<ExecutionResult> => {
    const first = await attempt(test);
    if (first.status !== "timed_out" || !breakerOpen()) return first;
    const second = await attempt(test);
    if (second.status !== "timed_out") {
      onRetryRescued({ testName: test.name, timeoutMs, status: second.status });
    }
    return { ...second, attempts: 2 };
  };

  const skippedResult = (
    test: RunnerTestCase,
    status: ExecutionResult["status"],
    stderr: string,
  ): ExecutionResult => ({
    testCaseId: test.id,
    name: test.name,
    visibility: test.visibility,
    weight: test.weight,
    args: test.args,
    status,
    passed: false,
    actual: null,
    expected: test.expected,
    stdout: "",
    stderr,
    durationMs: 0,
  });

  const slots: Array<ExecutionResult | undefined> = new Array<
    ExecutionResult | undefined
  >(testCases.length).fill(undefined);
  let failure: ProgramFailure | null = null;

  const first = testCases[0];
  if (first) {
    // The first test runs alone. A syntax error or a missing entry function
    // fails the whole program, so there is no point starting the others.
    const probe = await runOne(first);
    slots[0] = probe;

    if (probe.status === "error") {
      if (SYNTAX_PATTERN.test(probe.stderr)) {
        failure = {
          kind: "syntax",
          title: describeFailure(language, probe.stderr),
          stderr: probe.stderr,
        };
      } else if (
        MISSING_NAME_PATTERN.test(probe.stderr) &&
        !entryDefined(language, code, entryName)
      ) {
        failure = {
          kind: "missing_entry",
          title: `Entry function ${entryName} not found`,
          stderr: probe.stderr,
        };
      }
    }

    if (failure) {
      for (let index = 1; index < testCases.length; index += 1) {
        const test = testCases[index];
        if (test) {
          slots[index] = skippedResult(test, "error", `${SKIPPED_PREFIX}${failure.title}`);
        }
      }
    } else {
      await runPool({
        slots,
        concurrency: input.concurrency ?? RUN_CONCURRENCY,
        threshold: TIMEOUT_BREAKER_THRESHOLD,
        run: (index, breakerOpen) => {
          const test = testCases[index];
          if (!test) throw new Error(`No test at index ${index}`);
          return runOne(test, breakerOpen);
        },
      });
      // The breaker tripped: tests that never started count as timed out.
      for (let index = 1; index < testCases.length; index += 1) {
        const test = testCases[index];
        if (test && slots[index] === undefined) {
          slots[index] = skippedResult(test, "timed_out", BREAKER_SKIP_NOTE);
        }
      }
    }
  }
  const results = slots.filter(
    (slot): slot is ExecutionResult => slot !== undefined,
  );
  const count = (predicate: (result: ExecutionResult) => boolean) =>
    results.filter(predicate).length;
  const totalWeight = results.reduce((sum, result) => sum + result.weight, 0);
  const passedWeight = results.reduce(
    (sum, result) => sum + (result.passed ? result.weight : 0),
    0,
  );

  const status: RunnerStatus = failure
    ? "failed"
    : results.length > 0 && results.every((result) => result.status === "timed_out")
      ? "timed_out"
      : "completed";

  return {
    results,
    passedCount: count((result) => result.passed),
    totalCount: results.length,
    publicPassed: count((result) => result.passed && result.visibility === "public"),
    publicTotal: count((result) => result.visibility === "public"),
    hiddenPassed: count((result) => result.passed && result.visibility === "hidden"),
    hiddenTotal: count((result) => result.visibility === "hidden"),
    weightedScore: totalWeight === 0 ? 0 : passedWeight / totalWeight,
    durationMs: Date.now() - startedAt,
    status,
    failure,
  };
}
