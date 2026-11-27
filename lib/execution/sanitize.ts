import type { ExecutionResult, JsonValue } from "@/lib/db/schema";
import { failureFromResults } from "./runner";
import type { ExecutorInfo } from "./types";

type RunStatus = "queued" | "running" | "completed" | "failed" | "timed_out";
type Language = "python" | "javascript";

/** A stored execution run as read from `execution_runs`. */
export type StoredRun = {
  id: string;
  createdAt: Date;
  status: RunStatus;
  language: Language;
  turnIndex: number | null;
  durationMs: number;
  /** SHA-256 of the code that was run. */
  codeHash: string;
  results: ExecutionResult[];
  /** The run recorded when a defect was injected. Optional so older callers compile. */
  isInjectionBaseline?: boolean;
};

export type CandidatePublicResult = {
  testCaseId: string;
  name: string;
  visibility: "public";
  passed: boolean;
  status: ExecutionResult["status"];
  durationMs: number;
  args: JsonValue[];
  expected: JsonValue;
  actual: JsonValue;
  stdout: string;
  stderr: string;
};

/** Hidden tests expose only whether they passed. */
export type CandidateHiddenResult = {
  testCaseId: string;
  label: string;
  visibility: "hidden";
  passed: boolean;
  status: ExecutionResult["status"];
  durationMs: number;
};

export type CandidateResult = CandidatePublicResult | CandidateHiddenResult;

export type CandidateRunDto = {
  id: string;
  runNumber: number;
  createdAt: string;
  status: RunStatus;
  language: Language;
  turnIndex: number | null;
  /** SHA-256 of the code that was run; lets the client tell if the editor has changed since. */
  codeHash: string;
  /** True for the run of the mutated code recorded at injection. */
  isInjectionBaseline: boolean;
  passedCount: number;
  totalCount: number;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  weightedScore: number;
  durationMs: number;
  results: CandidateResult[];
  /** Set when the program itself could not run. Rows in `results` are then not shown. */
  failure: { title: string; stderr: string } | null;
  executor: ExecutorInfo;
  queueWaitMs: number | null;
};

export const INTERRUPTED_NOTE = "Interrupted by server restart";

export type SanitizeContext = {
  runNumber: number;
  executor: ExecutorInfo;
  queueWaitMs?: number | null;
};

/**
 * Builds the response a candidate may see. Public tests keep full detail.
 * Hidden tests are reduced to a label, pass flag, status, and duration: no
 * name, args, expected value, actual value, stdout, or stderr. The stored row
 * keeps everything for evaluators.
 */
export function sanitizeRunForCandidate(
  run: StoredRun,
  context: SanitizeContext,
): CandidateRunDto {
  let hiddenNumber = 0;
  const results: CandidateResult[] = run.results.map((result) => {
    if (result.visibility === "hidden") {
      hiddenNumber += 1;
      return {
        testCaseId: result.testCaseId,
        label: `Hidden test ${hiddenNumber}`,
        visibility: "hidden",
        passed: result.passed,
        status: result.status,
        durationMs: result.durationMs,
      };
    }
    return {
      testCaseId: result.testCaseId,
      name: result.name,
      visibility: "public",
      passed: result.passed,
      status: result.status,
      durationMs: result.durationMs,
      args: result.args ?? [],
      expected: result.expected,
      actual: result.actual,
      stdout: result.stdout,
      stderr: result.stderr,
    };
  });

  const of = (visibility: "public" | "hidden") =>
    run.results.filter((result) => result.visibility === visibility);
  const passedIn = (list: ExecutionResult[]) =>
    list.filter((result) => result.passed).length;
  const totalWeight = run.results.reduce((sum, result) => sum + result.weight, 0);
  const passedWeight = run.results.reduce(
    (sum, result) => sum + (result.passed ? result.weight : 0),
    0,
  );

  // A run reconciled after a restart has no results, only this note.
  const failure =
    run.status === "failed"
      ? run.results.length === 0
        ? { title: INTERRUPTED_NOTE, stderr: INTERRUPTED_NOTE }
        : failureFromResults(run.language, run.results)
      : null;

  return {
    id: run.id,
    runNumber: context.runNumber,
    createdAt: run.createdAt.toISOString(),
    status: run.status,
    language: run.language,
    turnIndex: run.turnIndex,
    codeHash: run.codeHash,
    isInjectionBaseline: run.isInjectionBaseline ?? false,
    passedCount: passedIn(run.results),
    totalCount: run.results.length,
    publicPassed: passedIn(of("public")),
    publicTotal: of("public").length,
    hiddenPassed: passedIn(of("hidden")),
    hiddenTotal: of("hidden").length,
    weightedScore: totalWeight === 0 ? 0 : passedWeight / totalWeight,
    durationMs: run.durationMs,
    results,
    failure: failure ? { title: failure.title, stderr: failure.stderr } : null,
    executor: context.executor,
    queueWaitMs: context.queueWaitMs ?? null,
  };
}
