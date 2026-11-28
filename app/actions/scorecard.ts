"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { denyUnless, EVALUATOR_OR_ADMIN } from "@/lib/auth/guard";
import { recomputeLimiter } from "@/lib/rate-limit";
import { saveEvaluatorNote as saveNote, ScorecardNotFound, scoreSession } from "@/lib/scoring/service";
import { sessionIdParamSchema } from "@/lib/session/schemas";

const noteSchema = z.object({
  sessionId: sessionIdParamSchema,
  note: z.string().max(4000),
});

export type SaveNoteResult =
  | { ok: true; savedAt: string }
  | { ok: false; error: "forbidden" | "invalid_request" | "no_scorecard" };

/** Saves the evaluator's note on a scorecard. Evaluator and admin only. */
export async function saveEvaluatorNote(sessionId: string, note: string): Promise<SaveNoteResult> {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = noteSchema.safeParse({ sessionId, note });
  if (!parsed.success) return { ok: false, error: "invalid_request" };
  try {
    const trimmed = parsed.data.note.trim();
    await saveNote(parsed.data.sessionId, trimmed === "" ? null : trimmed);
  } catch (error) {
    if (error instanceof ScorecardNotFound) return { ok: false, error: "no_scorecard" };
    throw error;
  }
  revalidatePath(`/evaluator/sessions/${parsed.data.sessionId}`);
  return { ok: true, savedAt: new Date().toISOString() };
}

/** Recomputes the score. Evaluator and admin only; the page confirms first. */
export async function recomputeScore(sessionId: string) {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = sessionIdParamSchema.safeParse(sessionId);
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  if (!recomputeLimiter.allow(parsed.data)) {
    return { ok: false as const, error: "rate_limited" as const, message: "Too many recompute requests. Please wait a moment." };
  }
  const record = await scoreSession(parsed.data, { force: true });
  revalidatePath(`/evaluator/sessions/${parsed.data}`);
  return record.status === "completed"
    ? ({ ok: true as const, version: record.version })
    : ({ ok: false as const, error: "scoring_failed" as const, message: record.error ?? "scoring failed" });
}
