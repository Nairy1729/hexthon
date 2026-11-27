import {
  assertSessionActive,
  InvalidTransition,
  SessionClosed,
  SessionNotFound,
  transition,
  type ClosedReason,
} from "./engine";
import { isLockPhase } from "./locks";
import { saveCurrentCode } from "./mutations";
import { getSessionSummary } from "./queries";

export type SubmitResult =
  | { ok: true }
  | { ok: false; error: "session_not_found" }
  | { ok: false; error: "session_closed"; reason: ClosedReason };

/**
 * Saves the final code and submits the session. The final run is the latest
 * finished run and the best run is the one with the most passed tests, both
 * read from the database, never from the client.
 */
export async function submitSessionWithCode(
  sessionId: string,
  code: string,
): Promise<SubmitResult> {
  try {
    const active = await assertSessionActive(sessionId);

    const saved = await saveCurrentCode(sessionId, code);
    if (!saved.ok) return saved;

    const summary = await getSessionSummary(sessionId);
    const finished = (summary?.runs ?? []).filter(
      (run) => run.status !== "queued" && run.status !== "running",
    );
    // Submitting after a defect was injected is a resubmission.
    const resubmit = isLockPhase(active.phase);
    await transition(
      sessionId,
      "submit",
      {
        finalRunId: finished[finished.length - 1]?.id ?? null,
        bestRunId: summary?.bestRun?.id ?? null,
      },
      resubmit
        ? {
            extraEvents: [
              {
                type: "resubmit",
                metadata: { debugResolved: active.debugResolvedAt !== null },
              },
            ],
          }
        : undefined,
    );
    return { ok: true };
  } catch (error) {
    if (error instanceof SessionClosed) {
      return { ok: false, error: "session_closed", reason: error.reason };
    }
    if (error instanceof SessionNotFound) {
      return { ok: false, error: "session_not_found" };
    }
    if (error instanceof InvalidTransition) {
      // Closed between the checks above and the transition.
      return { ok: false, error: "session_closed", reason: "submitted" };
    }
    throw error;
  }
}

export type ExpireResult =
  | { ok: true; expired: boolean; reason: ClosedReason | null }
  | { ok: false; error: "session_not_found" };

/**
 * Expires the session if its deadline has passed on the server clock. The
 * server decides, so a client clock that runs ahead cannot end a session
 * early: it gets `expired: false` and tries again. Idempotent.
 */
export async function expireIfDue(sessionId: string): Promise<ExpireResult> {
  try {
    await assertSessionActive(sessionId);
    return { ok: true, expired: false, reason: null };
  } catch (error) {
    if (error instanceof SessionClosed) {
      return { ok: true, expired: true, reason: error.reason };
    }
    if (error instanceof SessionNotFound) {
      return { ok: false, error: "session_not_found" };
    }
    throw error;
  }
}
