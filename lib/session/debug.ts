import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { FailingSummary } from "@/lib/ai/prompts";
import { db } from "@/lib/db";
import {
  bugTemplates,
  executionRuns,
  integrityEvents,
  promptTurns,
  sessions,
  type ExecutionResult,
} from "@/lib/db/schema";
import {
  failingSummaryFromResults,
  secondsBetween,
  summarizeBaseline,
  type DebugStateDto,
} from "./debug-summary";

export type { DebugStateDto };
import { LockedRevisionError, lockReasonFor, type LockState } from "./locks";

/** The injection cutoff and phase, for the history and turns locks. */
export async function getLockState(sessionId: string): Promise<LockState | null> {
  const [row] = await db
    .select({ phase: sessions.phase, cutoff: executionRuns.createdAt })
    .from(sessions)
    .leftJoin(executionRuns, eq(executionRuns.id, sessions.injectionRunId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ? { phase: row.phase, cutoff: row.cutoff ?? null } : null;
}

async function countDebugWork(sessionId: string): Promise<{ turns: number; runs: number }> {
  const [turns] = await db
    .select({ value: count() })
    .from(promptTurns)
    .where(and(eq(promptTurns.sessionId, sessionId), eq(promptTurns.phase, "debugging")));
  const [runs] = await db
    .select({ value: count() })
    .from(executionRuns)
    .where(
      and(
        eq(executionRuns.sessionId, sessionId),
        eq(executionRuns.phase, "debugging"),
        eq(executionRuns.isInjectionBaseline, false),
      ),
    );
  return { turns: turns?.value ?? 0, runs: runs?.value ?? 0 };
}

/** Null when no defect was ever injected into the session. */
export async function getDebugState(sessionId: string): Promise<DebugStateDto | null> {
  const [row] = await db
    .select({
      injectionRunId: sessions.injectionRunId,
      debugStartedAt: sessions.debugStartedAt,
      debugResolvedAt: sessions.debugResolvedAt,
      baselineAt: executionRuns.createdAt,
      baselineResults: executionRuns.results,
    })
    .from(sessions)
    .leftJoin(executionRuns, eq(executionRuns.id, sessions.injectionRunId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row || !row.injectionRunId || !row.baselineAt) return null;
  const work = await countDebugWork(sessionId);
  return {
    injectedAt: row.baselineAt.toISOString(),
    debugStartedAt: row.debugStartedAt?.toISOString() ?? null,
    debugResolvedAt: row.debugResolvedAt?.toISOString() ?? null,
    baseline: summarizeBaseline((row.baselineResults ?? []) as ExecutionResult[]),
    debugTurns: work.turns,
    debugRuns: work.runs,
  };
}

/**
 * Called after a run in the debugging phase in which every test passed. Sets
 * `debugResolvedAt` once and records the `debug_resolved` event in the same
 * transaction. The phase stays `debugging`. Returns whether this call did it.
 */
export async function recordDebugResolved(input: {
  sessionId: string;
  runId: string;
}): Promise<boolean> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(sessions)
      .set({ debugResolvedAt: now, updatedAt: now })
      .where(
        and(
          eq(sessions.id, input.sessionId),
          eq(sessions.phase, "debugging"),
          isNull(sessions.debugResolvedAt),
        ),
      )
      .returning({ injectionRunId: sessions.injectionRunId });
    if (!updated) return false;

    const [baseline] = updated.injectionRunId
      ? await tx
          .select({ createdAt: executionRuns.createdAt })
          .from(executionRuns)
          .where(eq(executionRuns.id, updated.injectionRunId))
          .limit(1)
      : [];
    const [turns] = await tx
      .select({ value: count() })
      .from(promptTurns)
      .where(
        and(eq(promptTurns.sessionId, input.sessionId), eq(promptTurns.phase, "debugging")),
      );
    const [runs] = await tx
      .select({ value: count() })
      .from(executionRuns)
      .where(
        and(
          eq(executionRuns.sessionId, input.sessionId),
          eq(executionRuns.phase, "debugging"),
          eq(executionRuns.isInjectionBaseline, false),
        ),
      );
    await tx.insert(integrityEvents).values({
      sessionId: input.sessionId,
      type: "debug_resolved",
      metadata: {
        runId: input.runId,
        debugTurns: turns?.value ?? 0,
        debugRuns: runs?.value ?? 0,
        secondsSinceInjection: baseline ? secondsBetween(baseline.createdAt, now) : null,
      },
    });
    return true;
  });
}

/**
 * The latest finished run, reduced to what a prompt may carry: public failing
 * names and a hidden failure count. Null before the first finished run.
 */
export async function getLatestFailingSummary(
  sessionId: string,
): Promise<FailingSummary | null> {
  const [row] = await db
    .select({ results: executionRuns.results })
    .from(executionRuns)
    .where(
      and(
        eq(executionRuns.sessionId, sessionId),
        eq(executionRuns.status, "completed"),
      ),
    )
    .orderBy(desc(executionRuns.createdAt))
    .limit(1);
  return row ? failingSummaryFromResults(row.results as ExecutionResult[]) : null;
}

export type DebugMockSource = {
  preInjectionCode: string;
  localizationKeywords: string[];
};

/** Server-only input for the mock assistant. Never serialize this to a client. */
export async function getDebugMockSource(sessionId: string): Promise<DebugMockSource | null> {
  const [row] = await db
    .select({
      preInjectionCode: sessions.preInjectionCode,
      keywords: bugTemplates.localizationKeywords,
    })
    .from(sessions)
    .leftJoin(bugTemplates, eq(bugTemplates.id, sessions.injectedBugTemplateId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row?.preInjectionCode) return null;
  return {
    preInjectionCode: row.preInjectionCode,
    localizationKeywords: row.keywords ?? ["return", "value"],
  };
}

export type RestorableCode = { code: string };

/**
 * The code behind a history entry id (`prompt:<id>` or `run:<id>`), for a
 * restore. Throws `LockedRevisionError` for an entry from before the
 * injection while the session is in bug_injected or debugging. Returns null
 * when the entry does not exist, belongs to another session, or has no code.
 */
export async function getRestorableCode(
  sessionId: string,
  entryId: string,
): Promise<RestorableCode | null> {
  const separator = entryId.indexOf(":");
  const kind = separator > 0 ? entryId.slice(0, separator) : "";
  const rowId = separator > 0 ? entryId.slice(separator + 1) : "";
  if ((kind !== "prompt" && kind !== "run") || !z.uuid().safeParse(rowId).success) return null;

  const lock = await getLockState(sessionId);
  if (!lock) return null;

  let createdAt: Date;
  let code: string;
  if (kind === "prompt") {
    const [row] = await db
      .select({ createdAt: promptTurns.createdAt, code: promptTurns.codeSnapshot })
      .from(promptTurns)
      .where(and(eq(promptTurns.id, rowId), eq(promptTurns.sessionId, sessionId)))
      .limit(1);
    if (!row) return null;
    ({ createdAt, code } = row);
  } else {
    const [row] = await db
      .select({ createdAt: executionRuns.createdAt, code: executionRuns.code })
      .from(executionRuns)
      .where(and(eq(executionRuns.id, rowId), eq(executionRuns.sessionId, sessionId)))
      .limit(1);
    if (!row) return null;
    ({ createdAt, code } = row);
  }
  if (lockReasonFor(createdAt, lock)) throw new LockedRevisionError();
  return code === "" ? null : { code };
}