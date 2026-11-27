import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, max, notInArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  challenges,
  executionRuns,
  integrityEvents,
  promptTurns,
  sessions,
  testCases,
  type ExecutionResult,
  type JsonValue,
} from "@/lib/db/schema";
import type { RunnerOutput, RunnerTestCase } from "./runner";
import { sanitizeRunForCandidate, type CandidateRunDto, type StoredRun } from "./sanitize";
import type { ExecutorInfo } from "./types";

type Language = "python" | "javascript";

export type RunContext = {
  session: {
    id: string;
    phase: (typeof sessions.$inferSelect)["phase"];
    language: Language;
  };
  entryName: string;
  /** ALL tests, hidden included. Server-side only; never serialize this. */
  testCases: RunnerTestCase[];
};

function readArgs(input: JsonValue): JsonValue[] {
  if (
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    Array.isArray(input.args)
  ) {
    return input.args;
  }
  return [];
}

export async function getRunContext(sessionId: string): Promise<RunContext | null> {
  const [row] = await db
    .select({
      id: sessions.id,
      phase: sessions.phase,
      language: sessions.language,
      challengeId: sessions.challengeId,
      functionSignature: challenges.functionSignature,
    })
    .from(sessions)
    .innerJoin(challenges, eq(challenges.id, sessions.challengeId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) return null;

  const tests = await db
    .select()
    .from(testCases)
    .where(eq(testCases.challengeId, row.challengeId))
    .orderBy(asc(testCases.orderIndex));

  return {
    session: { id: row.id, phase: row.phase, language: row.language },
    entryName: row.functionSignature[row.language],
    testCases: tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      args: readArgs(test.inputJson),
      expected: test.expectedJson,
    })),
  };
}

export function hashCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

export async function insertQueuedRun(input: {
  sessionId: string;
  phase: RunContext["session"]["phase"];
  language: Language;
  code: string;
}): Promise<{ id: string; runNumber: number }> {
  const [latest] = await db
    .select({ turnIndex: max(promptTurns.turnIndex) })
    .from(promptTurns)
    .where(eq(promptTurns.sessionId, input.sessionId));
  const [row] = await db
    .insert(executionRuns)
    .values({
      sessionId: input.sessionId,
      turnIndex: latest?.turnIndex ?? null,
      phase: input.phase,
      codeHash: hashCode(input.code),
      code: input.code,
      language: input.language,
      results: [],
      passedCount: 0,
      totalCount: 0,
      publicPassed: 0,
      hiddenPassed: 0,
      durationMs: 0,
      status: "queued",
    })
    .returning({ id: executionRuns.id });
  if (!row) throw new Error("Failed to insert execution run");
  const [total] = await db
    .select({ value: count() })
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, input.sessionId));
  return { id: row.id, runNumber: total?.value ?? 1 };
}

export async function markRunRunning(runId: string): Promise<void> {
  await db
    .update(executionRuns)
    .set({ status: "running", updatedAt: new Date() })
    .where(eq(executionRuns.id, runId));
}

/**
 * Persists the full runner output, hidden details included, and records the
 * `run_tests` IntegrityEvent and the saved code in one transaction. The phase
 * is not touched here.
 */
export async function completeRun(input: {
  runId: string;
  sessionId: string;
  code: string;
  output: RunnerOutput;
}): Promise<void> {
  const { output } = input;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(executionRuns)
      .set({
        results: output.results,
        passedCount: output.passedCount,
        totalCount: output.totalCount,
        publicPassed: output.publicPassed,
        hiddenPassed: output.hiddenPassed,
        durationMs: output.durationMs,
        status: output.status,
        updatedAt: now,
      })
      .where(eq(executionRuns.id, input.runId));
    // A run that finishes after submit or expiry must not overwrite the final code.
    await tx
      .update(sessions)
      .set({ currentCode: input.code, updatedAt: now })
      .where(
        and(
          eq(sessions.id, input.sessionId),
          notInArray(sessions.phase, ["submitted", "expired"]),
        ),
      );
    await tx.insert(integrityEvents).values({
      sessionId: input.sessionId,
      type: "run_tests",
      metadata: {
        runId: input.runId,
        passedCount: output.passedCount,
        totalCount: output.totalCount,
      },
    });
  });
}

export async function markRunTimedOut(runId: string): Promise<void> {
  await db
    .update(executionRuns)
    .set({ status: "timed_out", updatedAt: new Date() })
    .where(eq(executionRuns.id, runId));
}

export async function markRunFailed(runId: string): Promise<void> {
  await db
    .update(executionRuns)
    .set({ status: "failed", updatedAt: new Date() })
    .where(eq(executionRuns.id, runId));
}

/** A run the executor could not start never happened; it is not kept. */
export async function deleteRun(runId: string): Promise<void> {
  await db.delete(executionRuns).where(eq(executionRuns.id, runId));
}

type RunRow = typeof executionRuns.$inferSelect;

function toStoredRun(row: RunRow): StoredRun {
  return {
    id: row.id,
    createdAt: row.createdAt,
    status: row.status,
    language: row.language,
    turnIndex: row.turnIndex,
    durationMs: row.durationMs,
    codeHash: row.codeHash,
    results: row.results as ExecutionResult[],
    isInjectionBaseline: row.isInjectionBaseline,
  };
}

export async function getCandidateRun(
  runId: string,
  context: { runNumber: number; executor: ExecutorInfo; queueWaitMs: number | null },
): Promise<CandidateRunDto | null> {
  const [row] = await db
    .select()
    .from(executionRuns)
    .where(eq(executionRuns.id, runId))
    .limit(1);
  return row ? sanitizeRunForCandidate(toStoredRun(row), context) : null;
}

export const RUN_HISTORY_LIMIT = 20;

/** Newest first, sanitized for the candidate. */
export async function listCandidateRuns(
  sessionId: string,
  executor: ExecutorInfo,
): Promise<{ runs: CandidateRunDto[]; total: number }> {
  const [totalRow] = await db
    .select({ value: count() })
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, sessionId));
  const total = totalRow?.value ?? 0;
  const rows = await db
    .select()
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, sessionId))
    .orderBy(desc(executionRuns.createdAt))
    .limit(RUN_HISTORY_LIMIT);
  return {
    total,
    runs: rows.map((row, index) =>
      sanitizeRunForCandidate(toStoredRun(row), {
        runNumber: total - index,
        executor,
      }),
    ),
  };
}
