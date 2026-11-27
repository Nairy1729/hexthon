import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import {
  integrityEvents,
  sessions,
  type JsonValue,
} from "@/lib/db/schema";

/**
 * The session engine. This is the ONLY module that updates `sessions.phase`.
 * Routes and actions call `transition` and `assertSessionActive`.
 *
 * generating     --all_tests_passed--> tests_passing
 * tests_passing  --bug_injected-----> bug_injected
 * bug_injected   --debug_started----> debugging
 * generating | tests_passing | bug_injected | debugging --submit--> submitted
 * generating | tests_passing | bug_injected | debugging --expire--> expired
 */

export type Phase = (typeof sessions.$inferSelect)["phase"];
export type SessionEvent =
  | "all_tests_passed"
  | "bug_injected"
  | "debug_started"
  | "submit"
  | "expire";
export type IntegrityType = (typeof integrityEvents.$inferSelect)["type"];

export const ACTIVE_PHASES: readonly Phase[] = [
  "generating",
  "tests_passing",
  "bug_injected",
  "debugging",
];

const TRANSITIONS: Record<SessionEvent, { from: readonly Phase[]; to: Phase }> = {
  all_tests_passed: { from: ["generating"], to: "tests_passing" },
  bug_injected: { from: ["tests_passing"], to: "bug_injected" },
  debug_started: { from: ["bug_injected"], to: "debugging" },
  submit: { from: ACTIVE_PHASES, to: "submitted" },
  expire: { from: ACTIVE_PHASES, to: "expired" },
};

/** The IntegrityEvent each transition records. */
const INTEGRITY_TYPE: Record<SessionEvent, IntegrityType | null> = {
  all_tests_passed: "tests_passed",
  bug_injected: "bug_injected",
  debug_started: "debug_started",
  submit: "submit",
  expire: "time_expired",
};

export class InvalidTransition extends Error {
  readonly from: Phase;
  readonly event: SessionEvent;

  constructor(from: Phase, event: SessionEvent) {
    super(`Event "${event}" is not allowed in phase "${from}".`);
    this.name = "InvalidTransition";
    this.from = from;
    this.event = event;
  }
}

export type ClosedReason = "submitted" | "time_expired" | "not_started";

/** The session cannot take mutations. Maps to HTTP 409 `session_closed`. */
export class SessionClosed extends Error {
  readonly reason: ClosedReason;
  readonly phase: Phase;

  constructor(reason: ClosedReason, phase: Phase) {
    super(`Session is closed (${reason}).`);
    this.name = "SessionClosed";
    this.reason = reason;
    this.phase = phase;
  }
}

export class SessionNotFound extends Error {
  constructor(sessionId: string) {
    super(`Session ${sessionId} was not found.`);
    this.name = "SessionNotFound";
  }
}

export function isActivePhase(phase: Phase): boolean {
  return ACTIVE_PHASES.includes(phase);
}

export function canTransition(from: Phase, event: SessionEvent): boolean {
  return TRANSITIONS[event].from.includes(from);
}

export function nextPhase(from: Phase, event: SessionEvent): Phase {
  if (!canTransition(from, event)) throw new InvalidTransition(from, event);
  return TRANSITIONS[event].to;
}

export function integrityTypeFor(event: SessionEvent): IntegrityType | null {
  return INTEGRITY_TYPE[event];
}

function closedReasonFor(phase: Phase): ClosedReason {
  if (phase === "submitted") return "submitted";
  if (phase === "expired") return "time_expired";
  return "not_started";
}

// ---------------------------------------------------------------------------
// Engine with an injectable store, so the guard logic is testable without a DB.

export type EngineSession = {
  id: string;
  phase: Phase;
  startedAt: Date | null;
  deadlineAt: Date | null;
  submittedAt: Date | null;
  debugStartedAt: Date | null;
  debugResolvedAt: Date | null;
};

/** Session columns a transition may write together with the phase. */
export type SessionPatch = Partial<
  Pick<
    typeof sessions.$inferInsert,
    | "preInjectionCode"
    | "currentCode"
    | "injectedBugTemplateId"
    | "injectedDiff"
    | "injectionRunId"
  >
>;

export type ExtraIntegrityEvent = {
  type: IntegrityType;
  metadata: Record<string, JsonValue>;
};

export type TransitionOptions = {
  /**
   * Runs inside the transaction, after the guarded phase update succeeded and
   * before it commits. Writes made here are rolled back with it, and are never
   * run when the guard fails. The returned patch is applied to the session.
   */
  afterGuard?: (tx: DbTransaction) => Promise<SessionPatch>;
  /** Integrity events recorded in the same transaction as the transition. */
  extraEvents?: ExtraIntegrityEvent[];
};

export type TransitionRecord = {
  sessionId: string;
  from: Phase;
  to: Phase;
  event: SessionEvent;
  integrityType: IntegrityType | null;
  metadata: Record<string, JsonValue>;
  now: Date;
  options?: TransitionOptions;
};

export interface EngineStore {
  load(sessionId: string): Promise<EngineSession | null>;
  /**
   * Atomically moves the session from `from` to `to`, and records the
   * IntegrityEvent in the same transaction. The update is guarded by
   * `WHERE phase = from`: it returns null, and writes nothing, when another
   * request already moved the session.
   */
  applyTransition(record: TransitionRecord): Promise<EngineSession | null>;
}

const MAX_ATTEMPTS = 3;

export type EngineHooks = {
  /**
   * Called after a transition committed that closed the session (submit or
   * expire). Not awaited, and an error here never fails the transition. Not
   * called for an idempotent repeat that wrote nothing.
   */
  onClosed?: (sessionId: string, phase: "submitted" | "expired") => void;
};

export function createSessionEngine(
  store: EngineStore,
  clock: () => Date = () => new Date(),
  hooks: EngineHooks = {},
) {
  /**
   * Moves a session along the table. Idempotent: if the session is already in
   * the phase this event leads to (a double click, a retried request), the
   * current session is returned and nothing is written. Any other event that
   * is not allowed from the current phase throws `InvalidTransition`.
   */
  async function transition(
    sessionId: string,
    event: SessionEvent,
    metadata: Record<string, JsonValue> = {},
    options?: TransitionOptions,
  ): Promise<EngineSession> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const session = await store.load(sessionId);
      if (!session) throw new SessionNotFound(sessionId);

      if (!canTransition(session.phase, event)) {
        if (TRANSITIONS[event].to === session.phase) return session;
        throw new InvalidTransition(session.phase, event);
      }

      const updated = await store.applyTransition({
        sessionId,
        from: session.phase,
        to: nextPhase(session.phase, event),
        event,
        integrityType: integrityTypeFor(event),
        metadata,
        now: clock(),
        options,
      });
      if (updated) {
        if (updated.phase === "submitted" || updated.phase === "expired") {
          try {
            hooks.onClosed?.(sessionId, updated.phase);
          } catch (error) {
            console.error(`engine: onClosed hook failed for session ${sessionId}`, error);
          }
        }
        return updated;
      }
      // The guard failed: another request moved the session. Re-evaluate.
    }
    throw new Error(`Could not apply "${event}" to session ${sessionId}.`);
  }

  /**
   * Loads the session and returns it only if it can take mutations. A closed
   * phase throws `SessionClosed`. A past deadline expires the session (once)
   * and then throws `SessionClosed` with reason `time_expired`.
   */
  async function assertSessionActive(
    sessionId: string,
    options: { graceMs?: number } = {},
  ): Promise<EngineSession> {
    const graceMs = options.graceMs ?? 0;
    const session = await store.load(sessionId);
    if (!session) throw new SessionNotFound(sessionId);
    // Grace window: a write already in flight at the deadline is still accepted,
    // also after another request expired the session. Used by autosave only.
    if (
      graceMs > 0 &&
      session.deadlineAt &&
      (isActivePhase(session.phase) || session.phase === "expired") &&
      clock().getTime() <= session.deadlineAt.getTime() + graceMs
    ) {
      return session;
    }
    if (!isActivePhase(session.phase)) {
      throw new SessionClosed(closedReasonFor(session.phase), session.phase);
    }
    if (session.deadlineAt && session.deadlineAt.getTime() < clock().getTime()) {
      try {
        await transition(sessionId, "expire", {
          deadlineAt: session.deadlineAt.toISOString(),
        });
      } catch (error) {
        if (!(error instanceof InvalidTransition)) throw error;
        // Submitted between the load and the expiry: report what it became.
        const latest = await store.load(sessionId);
        if (latest) {
          throw new SessionClosed(closedReasonFor(latest.phase), latest.phase);
        }
      }
      throw new SessionClosed("time_expired", "expired");
    }
    return session;
  }

  /** The first prompt or run after a defect is injected starts debugging. */
  async function startDebuggingIfNeeded(
    session: EngineSession,
    metadata: Record<string, JsonValue> = {},
  ): Promise<EngineSession> {
    if (session.phase !== "bug_injected") return session;
    return transition(session.id, "debug_started", metadata);
  }

  return { transition, assertSessionActive, startDebuggingIfNeeded };
}

// ---------------------------------------------------------------------------
// The Drizzle store. The database is imported lazily so the pure table and the
// engine logic can be tested without DATABASE_URL.

const sessionColumns = {
  id: sessions.id,
  phase: sessions.phase,
  startedAt: sessions.startedAt,
  deadlineAt: sessions.deadlineAt,
  submittedAt: sessions.submittedAt,
  debugStartedAt: sessions.debugStartedAt,
  debugResolvedAt: sessions.debugResolvedAt,
};

const drizzleStore: EngineStore = {
  async load(sessionId) {
    const { db } = await import("@/lib/db");
    const [row] = await db
      .select(sessionColumns)
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .limit(1);
    return row ?? null;
  },
  async applyTransition(record) {
    const { db } = await import("@/lib/db");
    return db.transaction(async (tx) => {
      const [row] = await tx
        .update(sessions)
        .set({
          phase: record.to,
          updatedAt: record.now,
          ...(record.to === "submitted" ? { submittedAt: record.now } : {}),
          ...(record.to === "debugging" ? { debugStartedAt: record.now } : {}),
        })
        .where(and(eq(sessions.id, record.sessionId), eq(sessions.phase, record.from)))
        .returning(sessionColumns);
      if (!row) return null;
      let result = row;
      const patch = await record.options?.afterGuard?.(tx);
      if (patch && Object.keys(patch).length > 0) {
        const [patched] = await tx
          .update(sessions)
          .set(patch)
          .where(eq(sessions.id, record.sessionId))
          .returning(sessionColumns);
        if (patched) result = patched;
      }
      if (record.integrityType) {
        await tx.insert(integrityEvents).values({
          sessionId: record.sessionId,
          type: record.integrityType,
          metadata: record.metadata,
        });
      }
      for (const extra of record.options?.extraEvents ?? []) {
        await tx.insert(integrityEvents).values({
          sessionId: record.sessionId,
          type: extra.type,
          metadata: extra.metadata,
        });
      }
      return result;
    });
  },
};

/**
 * A closed session is scored in the background. The import is lazy so the
 * engine has no static dependency on scoring, and `force` makes sure a stale
 * pending row is recomputed.
 */
const engine = createSessionEngine(drizzleStore, () => new Date(), {
  onClosed: (sessionId) => {
    void import("@/lib/scoring/service")
      .then(({ scoreInBackground }) => scoreInBackground(sessionId, { force: true }))
      .catch((error: unknown) => console.error(`scoring: could not start for session ${sessionId}`, error));
  },
});

export const transition = engine.transition;
export const assertSessionActive = engine.assertSessionActive;
export const startDebuggingIfNeeded = engine.startDebuggingIfNeeded;
