import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { integrityEvents } from "@/lib/db/schema";

/** True once an admin switched this session to the mock provider (a `provider_fallback` event exists). */
export async function sessionUsesMock(sessionId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: integrityEvents.id })
    .from(integrityEvents)
    .where(and(eq(integrityEvents.sessionId, sessionId), eq(integrityEvents.type, "provider_fallback")))
    .limit(1);
  return Boolean(row);
}

/** Records the switch once per session. Generation reads it through `sessionUsesMock`. */
export async function recordProviderFallback(
  sessionId: string,
  detail: { from: string; to: "mock" },
): Promise<{ recorded: boolean }> {
  if (await sessionUsesMock(sessionId)) return { recorded: false };
  await db.insert(integrityEvents).values({
    sessionId,
    type: "provider_fallback",
    metadata: detail,
  });
  return { recorded: true };
}
