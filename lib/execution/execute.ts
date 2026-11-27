import { describeExecutor, getExecutor } from "@/lib/execution";
import { enqueueRun, isRunInFlight, RunInProgressError, RunTimeoutError } from "@/lib/execution/queue";
import {
  completeRun,
  deleteRun,
  getCandidateRun,
  getRunContext,
  insertQueuedRun,
  markRunFailed,
  markRunRunning,
  markRunTimedOut,
} from "@/lib/execution/runs";
import { runTests } from "@/lib/execution/runner";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import { ExecutorError } from "@/lib/execution/types";
import { getDebugState, recordDebugResolved } from "@/lib/session/debug";
import type { DebugStateDto } from "@/lib/session/debug-summary";
import {
  InvalidTransition,
  startDebuggingIfNeeded,
  transition,
  type EngineSession,
  type Phase,
} from "@/lib/session/engine";
import { getSessionState } from "@/lib/session/queries";

export const EXECUTOR_HINT = "Set EXECUTOR=local or start Piston";

export type ExecuteRunFailure = {
  ok: false;
  status: number;
  error: string;
  extra: Record<string, unknown>;
};

export type ExecuteRunSuccess = {
  ok: true;
  run: CandidateRunDto;
  phase: Phase;
  debug: DebugStateDto | null;
  /** True when every test, hidden ones included, passed. */
  allPassed: boolean;
};

export type ExecuteRunOutcome = ExecuteRunFailure | ExecuteRunSuccess;

function failure(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
): ExecuteRunFailure {
  return { ok: false, status, error, extra };
}

/**
 * One test run for a session, from queueing to the phase change it causes.
 * The run route and the synthetic-candidate script both call this: the first
 * all-pass run in `generating` moves the session to `tests_passing`, and the
 * first all-pass run in `debugging` records `debug_resolved`.
 * The caller has already asserted the session is active and passes it in.
 */
export async function executeRun(input: {
  sessionId: string;
  session: EngineSession;
  code: string;
}): Promise<ExecuteRunOutcome> {
  const { sessionId, code } = input;
  const context = await getRunContext(sessionId);
  if (!context) return failure(404, "session_not_found");
  // Checked and enqueued in the same tick, so two requests cannot both pass.
  if (isRunInFlight(sessionId)) return failure(409, "run_in_progress");

  // The first run after a bug is injected starts the debugging phase.
  const active = await startDebuggingIfNeeded(input.session, { trigger: "run" });
  context.session.phase = active.phase;

  const executor = getExecutor();
  const info = describeExecutor();
  const enqueuedAt = Date.now();
  let queueWaitMs = 0;
  let allPassed = false;

  // The job waits for the queued row, so the row exists before the job runs.
  let resolveRunId: (value: { id: string; runNumber: number }) => void = () => {};
  let rejectRunId: (reason: unknown) => void = () => {};
  const queuedRow = new Promise<{ id: string; runNumber: number }>((resolve, reject) => {
    resolveRunId = resolve;
    rejectRunId = reject;
  });
  queuedRow.catch(() => {});

  const job = enqueueRun(sessionId, async () => {
    const queued = await queuedRow;
    queueWaitMs = Date.now() - enqueuedAt;
    await markRunRunning(queued.id);
    try {
      const output = await runTests({
        language: context.session.language,
        code,
        entryName: context.entryName,
        testCases: context.testCases,
        executor,
      });
      await completeRun({ runId: queued.id, sessionId, code, output });
      allPassed =
        output.status === "completed" &&
        output.totalCount > 0 &&
        output.passedCount === output.totalCount;
    } catch (error) {
      if (error instanceof ExecutorError) await deleteRun(queued.id);
      else await markRunFailed(queued.id);
      throw error;
    }
    return queued;
  });
  job.catch(() => {});

  try {
    const queued = await insertQueuedRun({
      sessionId,
      phase: context.session.phase,
      language: context.session.language,
      code,
    });
    resolveRunId(queued);
  } catch (error) {
    rejectRunId(error);
  }

  try {
    const queued = await job;
    const run = await getCandidateRun(queued.id, {
      runNumber: queued.runNumber,
      executor: info,
      queueWaitMs,
    });
    if (!run) return failure(500, "run_not_found");

    let phase = context.session.phase;
    if (phase === "generating" && allPassed) {
      // First green: every test passed, hidden ones included.
      try {
        const next = await transition(sessionId, "all_tests_passed", {
          runId: queued.id,
          passedCount: run.passedCount,
          totalCount: run.totalCount,
        });
        phase = next.phase;
      } catch (error) {
        if (!(error instanceof InvalidTransition)) throw error;
        // The session closed while the run was in flight.
        phase = (await getSessionState(sessionId))?.phase ?? phase;
      }
    }
    // Debugging: the first run with every test passing resolves the defect.
    // The phase stays `debugging`; submitting is up to the candidate.
    if (phase === "debugging" && allPassed) {
      await recordDebugResolved({ sessionId, runId: queued.id });
    }
    const debug = phase === "debugging" ? await getDebugState(sessionId) : null;
    return { ok: true, run, phase, debug, allPassed };
  } catch (error) {
    if (error instanceof RunInProgressError) return failure(409, "run_in_progress");
    if (error instanceof ExecutorError) {
      return failure(503, "executor_unavailable", {
        hint: EXECUTOR_HINT,
        message: error.message,
      });
    }
    if (error instanceof RunTimeoutError) {
      const queued = await queuedRow.catch(() => null);
      if (queued) await markRunTimedOut(queued.id);
      return failure(504, "run_timeout", {
        message: "The run exceeded 45 seconds and was stopped.",
      });
    }
    console.error("run: failed", error);
    return failure(500, "run_failed", {
      message: "The run could not be completed. Retry.",
    });
  }
}
