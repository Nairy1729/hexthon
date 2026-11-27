import { NextResponse } from "next/server";
import {
  assertSessionActive,
  SessionClosed,
  SessionNotFound,
  type EngineSession,
} from "./engine";

export type GuardResult =
  | { ok: true; session: EngineSession }
  | { ok: false; response: NextResponse };

export function sessionClosedResponse(error: SessionClosed): NextResponse {
  return NextResponse.json(
    { error: "session_closed", reason: error.reason, phase: error.phase },
    { status: 409 },
  );
}

/**
 * Call at the top of every mutating route. Returns the active session, or the
 * response to send: 404 `session_not_found`, or 409 `session_closed` with a
 * `reason` (`submitted`, `time_expired`). A past deadline expires the session
 * as a side effect, so the next load shows the closed view.
 */
export async function guardActiveSession(sessionId: string): Promise<GuardResult> {
  try {
    return { ok: true, session: await assertSessionActive(sessionId) };
  } catch (error) {
    if (error instanceof SessionClosed) {
      return { ok: false, response: sessionClosedResponse(error) };
    }
    if (error instanceof SessionNotFound) {
      return {
        ok: false,
        response: NextResponse.json({ error: "session_not_found" }, { status: 404 }),
      };
    }
    throw error;
  }
}
