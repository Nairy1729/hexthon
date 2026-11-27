import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { integrityEvents, sessions, type JsonValue } from "@/lib/db/schema";
import {
  assertSessionActive,
  SessionClosed,
  SessionNotFound,
  type ClosedReason,
} from "./engine";

export const AUTOSAVE_EVENT_INTERVAL_MS = 30_000;
/**
 * A save already in flight when the deadline passes is still accepted for this
 * long. Only saves get it: generate, run, and submit stay strict.
 */
export const SAVE_GRACE_MS = 2_000;

type Failure =
  | { ok: false; error: "session_not_found" }
  | { ok: false; error: "session_closed"; reason: ClosedReason };

export type SaveCodeResult =
  | { ok: true; savedAt: string; autosaveLogged: boolean }
  | Failure;

/** Turns the engine's errors into a result the client can branch on. */
async function guard(
  sessionId: string,
  options: { graceMs?: number } = {},
): Promise<Failure | null> {
  try {
    await assertSessionActive(sessionId, options);
    return null;
  } catch (error) {
    if (error instanceof SessionClosed) {
      return { ok: false, error: "session_closed", reason: error.reason };
    }
    if (error instanceof SessionNotFound) {
      return { ok: false, error: "session_not_found" };
    }
    throw error;
  }
}

/**
 * Writes the editor contents to `sessions.currentCode`. An `autosave`
 * IntegrityEvent is recorded at most once per 30 seconds, enforced here so a
 * second tab cannot flood the log.
 */
export async function saveCurrentCode(
  sessionId: string,
  code: string,
): Promise<SaveCodeResult> {
  const failure = await guard(sessionId, { graceMs: SAVE_GRACE_MS });
  if (failure) return failure;

  const now = new Date();
  await db
    .update(sessions)
    .set({ currentCode: code, updatedAt: now })
    .where(and(eq(sessions.id, sessionId), ne(sessions.phase, "submitted")));

  const [latest] = await db
    .select({ createdAt: integrityEvents.createdAt })
    .from(integrityEvents)
    .where(
      and(
        eq(integrityEvents.sessionId, sessionId),
        eq(integrityEvents.type, "autosave"),
      ),
    )
    .orderBy(desc(integrityEvents.createdAt))
    .limit(1);
  const due =
    !latest || now.getTime() - latest.createdAt.getTime() >= AUTOSAVE_EVENT_INTERVAL_MS;
  if (due) {
    await db.insert(integrityEvents).values({
      sessionId,
      type: "autosave",
      metadata: { chars: code.length },
    });
  }
  return { ok: true, savedAt: now.toISOString(), autosaveLogged: due };
}

export type RecordEventResult = { ok: true } | Failure;

export async function recordClientEvent(
  sessionId: string,
  type: "paste" | "tab_blur" | "tab_focus",
  metadata: Record<string, JsonValue>,
): Promise<RecordEventResult> {
  const failure = await guard(sessionId);
  if (failure) return failure;
  await db.insert(integrityEvents).values({ sessionId, type, metadata });
  return { ok: true };
}

export type BudgetWarningResult =
  | { ok: true; recorded: boolean }
  | { ok: false; error: "invalid_threshold" }
  | Failure;

/**
 * Marks one budget threshold (50, 75 or 90) as shown and writes a
 * `budget_warning` event. Atomic: the update only matches while the threshold
 * is unsent and usage has really reached it, so a reload or a second tab never
 * records it twice and a client cannot claim a threshold early.
 */
export async function recordBudgetWarning(
  sessionId: string,
  threshold: number,
): Promise<BudgetWarningResult> {
  if (threshold !== 50 && threshold !== 75 && threshold !== 90) {
    return { ok: false, error: "invalid_threshold" };
  }
  const failure = await guard(sessionId);
  if (failure) return failure;
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(sessions)
      .set({
        budgetWarningsSent: sql`array_append(${sessions.budgetWarningsSent}, ${threshold}::integer)`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(sessions.id, sessionId),
          sql`NOT (${threshold}::integer = ANY(${sessions.budgetWarningsSent}))`,
          sql`${sessions.tokensUsed} * 100 >= ${threshold}::integer * ${sessions.tokenBudget}`,
        ),
      )
      .returning({ tokensUsed: sessions.tokensUsed, tokenBudget: sessions.tokenBudget });
    if (!updated) return { ok: true as const, recorded: false };
    await tx.insert(integrityEvents).values({
      sessionId,
      type: "budget_warning",
      metadata: {
        threshold,
        tokensUsed: updated.tokensUsed,
        tokenBudget: updated.tokenBudget,
      },
    });
    return { ok: true as const, recorded: true };
  });
}

/** Logs that the candidate accepted a pre-send efficiency hint's fix. */
export async function recordHintAccepted(
  sessionId: string,
  code: string,
  tokensTrimmed: number,
): Promise<RecordEventResult> {
  const failure = await guard(sessionId);
  if (failure) return failure;
  await db
    .insert(integrityEvents)
    .values({ sessionId, type: "hint_accepted", metadata: { code, tokensTrimmed } });
  return { ok: true };
}
