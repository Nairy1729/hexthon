import { and, count, desc, eq, max } from "drizzle-orm";
import { selectAndApply, pickCleanCode, InjectionImpossibleError } from "@/lib/bugs/injector";
import { db } from "@/lib/db";
import {
  bugTemplates,
  executionRuns,
  promptTurns,
  sessions,
} from "@/lib/db/schema";
import { describeExecutor, getExecutor } from "@/lib/execution";
import { enqueueRun, RunInProgressError, RunTimeoutError } from "@/lib/execution/queue";
import { getCandidateRun, getRunContext, hashCode } from "@/lib/execution/runs";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import { ExecutorError } from "@/lib/execution/types";
import { summarizeBaseline, type DebugBaselineDto } from "./debug-summary";
import {
  assertSessionActive,
  InvalidTransition,
  SessionClosed,
  SessionNotFound,
  transition,
  type ClosedReason,
  type Phase,
} from "./engine";

/**
 * What the candidate receives. Never carries the diff, the template key,
 * title, description, or keywords: those stay on the server.
 */
export type InjectSuccess = {
  ok: true;
  phase: Phase;
  baselineRun: CandidateRunDto;
  banner: DebugBaselineDto;
  /** The mutated code, now the editor content. */
  code: string;
};

export type InjectFailure =
  | { ok: false; error: "session_not_found" }
  | { ok: false; error: "session_closed"; reason: ClosedReason }
  | { ok: false; error: "wrong_phase"; phase: Phase }
  | { ok: false; error: "run_in_progress" }
  | { ok: false; error: "run_timeout" }
  | { ok: false; error: "executor_unavailable"; message: string }
  | { ok: false; error: "injection_failed"; message: string };

export type InjectResult = InjectSuccess | InjectFailure;

type SessionRow = typeof sessions.$inferSelect;

async function loadSession(sessionId: string): Promise<SessionRow | null> {
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  return row ?? null;
}

async function existingInjection(session: SessionRow): Promise<InjectSuccess | null> {
  if (!session.injectionRunId) return null;
  const [totalRow] = await db
    .select({ value: count() })
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, session.id));
  const baselineRun = await getCandidateRun(session.injectionRunId, {
    runNumber: totalRow?.value ?? 1,
    executor: describeExecutor(),
    queueWaitMs: null,
  });
  if (!baselineRun) return null;
  return {
    ok: true,
    phase: session.phase,
    baselineRun,
    banner: summarizeBaselineFromRun(baselineRun),
    code: session.currentCode,
  };
}

function summarizeBaselineFromRun(run: CandidateRunDto): DebugBaselineDto {
  const publicFailed = run.publicTotal - run.publicPassed;
  const hiddenFailed = run.hiddenTotal - run.hiddenPassed;
  return {
    failed: publicFailed + hiddenFailed,
    total: run.totalCount,
    publicFailed,
    hiddenFailed,
  };
}

/**
 * Injects a defect into the candidate's own passing code. Only from
 * `tests_passing`. Holds the per-session execution lock for the whole job, so
 * it cannot overlap a run. Repeating the call after it succeeded returns the
 * stored injection instead of injecting again.
 */
export async function injectBug(sessionId: string): Promise<InjectResult> {
  try {
    const active = await assertSessionActive(sessionId);

    if (active.phase !== "tests_passing") {
      const session = await loadSession(sessionId);
      if (
        session &&
        (active.phase === "bug_injected" || active.phase === "debugging")
      ) {
        const existing = await existingInjection(session);
        if (existing) return existing;
      }
      return { ok: false, error: "wrong_phase", phase: active.phase };
    }

    return await enqueueRun(sessionId, () => performInjection(sessionId));
  } catch (error) {
    if (error instanceof SessionClosed) {
      return { ok: false, error: "session_closed", reason: error.reason };
    }
    if (error instanceof SessionNotFound) return { ok: false, error: "session_not_found" };
    if (error instanceof RunInProgressError) return { ok: false, error: "run_in_progress" };
    if (error instanceof RunTimeoutError) return { ok: false, error: "run_timeout" };
    if (error instanceof ExecutorError) {
      return { ok: false, error: "executor_unavailable", message: error.message };
    }
    if (error instanceof InjectionImpossibleError) {
      return { ok: false, error: "injection_failed", message: error.message };
    }
    if (error instanceof InvalidTransition) {
      return { ok: false, error: "wrong_phase", phase: error.from };
    }
    throw error;
  }
}

async function performInjection(sessionId: string): Promise<InjectResult> {
  const session = await loadSession(sessionId);
  if (!session) return { ok: false, error: "session_not_found" };
  if (session.phase !== "tests_passing") {
    const existing = await existingInjection(session);
    return existing ?? { ok: false, error: "wrong_phase", phase: session.phase };
  }

  const context = await getRunContext(sessionId);
  if (!context) return { ok: false, error: "session_not_found" };

  const greenRuns = await db
    .select({
      code: executionRuns.code,
      codeHash: executionRuns.codeHash,
      passedCount: executionRuns.passedCount,
      totalCount: executionRuns.totalCount,
    })
    .from(executionRuns)
    .where(
      and(
        eq(executionRuns.sessionId, sessionId),
        eq(executionRuns.status, "completed"),
        eq(executionRuns.isInjectionBaseline, false),
      ),
    )
    .orderBy(desc(executionRuns.createdAt))
    .limit(50);
  const green = greenRuns.find((run) => run.totalCount > 0 && run.passedCount === run.totalCount);

  const cleanCode = pickCleanCode({
    currentCode: session.currentCode,
    lastGreen: green ? { code: green.code, codeHash: green.codeHash } : null,
  });

  const templates = await db
    .select()
    .from(bugTemplates)
    .where(
      and(
        eq(bugTemplates.challengeId, session.challengeId),
        eq(bugTemplates.language, session.language),
      ),
    );

  const injection = await selectAndApply({
    session: {
      id: session.id,
      seed: session.seed,
      language: session.language,
      currentCode: cleanCode,
    },
    challenge: { entryName: context.entryName },
    templates: templates.map((template) => ({
      id: template.id,
      key: template.key,
      language: template.language,
      transform: template.transform,
      localizationKeywords: template.localizationKeywords,
    })),
    testCases: context.testCases,
    executor: getExecutor(),
  });

  const output = injection.baselineRun;
  const baseline = summarizeBaseline(output.results);
  const persisted: { runId: string | null } = { runId: null };

  await transition(
    sessionId,
    "bug_injected",
    {
      templateKey: injection.template.key,
      failed: baseline.failed,
      publicFailed: baseline.publicFailed,
      hiddenFailed: baseline.hiddenFailed,
      lastResort: injection.lastResort,
    },
    {
      // Runs inside the transition's transaction, after the `tests_passing`
      // guard held, so a double click writes nothing the second time.
      afterGuard: async (tx) => {
        const [latestTurn] = await tx
          .select({ turnIndex: max(promptTurns.turnIndex) })
          .from(promptTurns)
          .where(eq(promptTurns.sessionId, sessionId));
        const [row] = await tx
          .insert(executionRuns)
          .values({
            sessionId,
            turnIndex: latestTurn?.turnIndex ?? null,
            phase: "bug_injected",
            codeHash: hashCode(injection.mutatedCode),
            code: injection.mutatedCode,
            language: session.language,
            results: output.results,
            passedCount: output.passedCount,
            totalCount: output.totalCount,
            publicPassed: output.publicPassed,
            hiddenPassed: output.hiddenPassed,
            durationMs: output.durationMs,
            status: output.status,
            isInjectionBaseline: true,
          })
          .returning({ id: executionRuns.id });
        if (!row) throw new Error("Failed to insert the injection baseline run");
        persisted.runId = row.id;
        return {
          preInjectionCode: cleanCode,
          currentCode: injection.mutatedCode,
          injectedBugTemplateId: injection.template.id,
          injectedDiff: injection.diff,
          injectionRunId: row.id,
        };
      },
    },
  );

  const stored = await loadSession(sessionId);
  if (!stored) return { ok: false, error: "session_not_found" };
  const baselineRunId = persisted.runId;
  if (baselineRunId === null) {
    // Another request injected between our check and the transition.
    const existing = await existingInjection(stored);
    return existing ?? { ok: false, error: "wrong_phase", phase: stored.phase };
  }

  const [totalRow] = await db
    .select({ value: count() })
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, sessionId));
  const baselineRun = await getCandidateRun(baselineRunId, {
    runNumber: totalRow?.value ?? 1,
    executor: describeExecutor(),
    queueWaitMs: null,
  });
  if (!baselineRun) {
    return { ok: false, error: "injection_failed", message: "The baseline run was not saved." };
  }
  return {
    ok: true,
    phase: stored.phase,
    baselineRun,
    banner: baseline,
    code: injection.mutatedCode,
  };
}
