"use server";

import { denyUnless, ADMIN_ONLY } from "@/lib/auth/guard";
import { sessionIdParamSchema } from "@/lib/session/schemas";
import { describeProvider } from "@/lib/ai/providers";
import { recordProviderFallback } from "@/lib/ai/fallback";
import { assertSessionActive, SessionClosed, SessionNotFound } from "@/lib/session/engine";

/**
 * Admin persona only: answer this session's remaining generation requests from
 * the offline mock model. Recorded as an integrity event so the evaluator can
 * see which turns came from which provider.
 */
export async function switchSessionToMock(sessionId: string) {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = sessionIdParamSchema.safeParse(sessionId);
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  try {
    await assertSessionActive(parsed.data);
  } catch (error) {
    if (error instanceof SessionClosed) return { ok: false as const, error: "session_closed" as const };
    if (error instanceof SessionNotFound) return { ok: false as const, error: "session_not_found" as const };
    throw error;
  }
  let from = "unknown";
  try {
    from = describeProvider().provider;
  } catch {
    // An invalid AI_PROVIDER is one of the reasons to switch; record it as unknown.
  }
  const result = await recordProviderFallback(parsed.data, { from, to: "mock" });
  return { ok: true as const, recorded: result.recorded };
}
