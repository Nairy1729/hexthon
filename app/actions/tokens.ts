"use server";

import { z } from "zod";
import { recordBudgetWarning, recordHintAccepted } from "@/lib/session/mutations";
import { sessionIdParamSchema } from "@/lib/session/schemas";

const warningSchema = z.object({
  sessionId: sessionIdParamSchema,
  threshold: z.number().int(),
});

const hintSchema = z.object({
  sessionId: sessionIdParamSchema,
  code: z.enum(["statement_repeat", "code_paste", "near_duplicate", "vague", "oversized"]),
  tokensTrimmed: z.number().int().nonnegative().max(1_000_000),
});

/** Records the 50, 75 or 90 percent budget warning once per session. */
export async function markBudgetWarning(sessionId: string, threshold: number) {
  const parsed = warningSchema.safeParse({ sessionId, threshold });
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  return recordBudgetWarning(parsed.data.sessionId, parsed.data.threshold);
}

/** Records that the candidate trimmed a prompt using a hint's fix. */
export async function recordHintAcceptedAction(input: unknown) {
  const parsed = hintSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  return recordHintAccepted(parsed.data.sessionId, parsed.data.code, parsed.data.tokensTrimmed);
}
