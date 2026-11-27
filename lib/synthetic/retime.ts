import { eq, getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { AnyColumn } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  executionRuns,
  integrityEvents,
  promptTurns,
  sessions,
  tokenLedger,
} from "@/lib/db/schema";

export type RetimePlan = {
  /** New value for `sessions.startedAt`. */
  newStart: Date;
  /** Every persisted offset from the real start is multiplied by this. At least 1. */
  scale: number;
};

/**
 * A synthetic session is driven in seconds. To look like a real sitting, its
 * timestamps are moved to `newStart` and stretched so the whole session spans
 * `targetDurationMs`. The scale never shrinks the real timeline.
 */
export function planRetime(input: {
  realStart: Date;
  realEnd: Date;
  newStart: Date;
  targetDurationMs: number;
}): RetimePlan {
  const real = Math.max(1, input.realEnd.getTime() - input.realStart.getTime());
  return {
    newStart: input.newStart,
    scale: Math.max(1, input.targetDurationMs / real),
  };
}

/** Maps one persisted instant onto the retimed timeline. */
export function retimeInstant(at: Date, realStart: Date, plan: RetimePlan): Date {
  const offset = at.getTime() - realStart.getTime();
  return new Date(plan.newStart.getTime() + Math.round(offset * plan.scale));
}

type TimestampColumns = Record<string, AnyColumn>;

function timestampColumns(table: PgTable, except: string[] = []): TimestampColumns {
  const columns = getTableColumns(table) as Record<string, AnyColumn>;
  const picked: TimestampColumns = {};
  for (const [key, column] of Object.entries(columns)) {
    if (column.columnType === "PgTimestamp" && !except.includes(key)) picked[key] = column;
  }
  return picked;
}

function shifted(column: AnyColumn, realStart: Date, plan: RetimePlan) {
  return sql`${plan.newStart.toISOString()}::timestamptz + (${column} - ${realStart.toISOString()}::timestamptz) * ${plan.scale}::float8`;
}

/**
 * Offsets every persisted timestamp of one session: the session row, its
 * PromptTurns, ExecutionRuns, TokenLedger rows and IntegrityEvents. The
 * deadline is not stretched: it is `newStart` plus the time limit. The
 * Scorecard is not touched; recompute it afterwards.
 */
export async function retimeSession(input: {
  sessionId: string;
  newStart: Date;
  targetDurationMs: number;
  timeLimitMin: number;
}): Promise<RetimePlan> {
  const [session] = await db
    .select({ startedAt: sessions.startedAt })
    .from(sessions)
    .where(eq(sessions.id, input.sessionId))
    .limit(1);
  if (!session?.startedAt) throw new Error(`Session ${input.sessionId} has no start time.`);
  const realStart = session.startedAt;
  const plan = planRetime({
    realStart,
    realEnd: new Date(),
    newStart: input.newStart,
    targetDurationMs: input.targetDurationMs,
  });

  const children = [
    [promptTurns, promptTurns.sessionId],
    [executionRuns, executionRuns.sessionId],
    [tokenLedger, tokenLedger.sessionId],
    [integrityEvents, integrityEvents.sessionId],
  ] as const;

  await db.transaction(async (tx) => {
    for (const [table, sessionColumn] of children) {
      const set: Record<string, ReturnType<typeof shifted>> = {};
      for (const [key, column] of Object.entries(timestampColumns(table))) {
        set[key] = shifted(column, realStart, plan);
      }
      await tx.update(table).set(set).where(eq(sessionColumn, input.sessionId));
    }
    const set: Record<string, ReturnType<typeof shifted> | Date> = {};
    for (const [key, column] of Object.entries(timestampColumns(sessions, ["deadlineAt"]))) {
      set[key] = shifted(column, realStart, plan);
    }
    set.deadlineAt = new Date(plan.newStart.getTime() + input.timeLimitMin * 60_000);
    await tx.update(sessions).set(set).where(eq(sessions.id, input.sessionId));
  });
  return plan;
}
