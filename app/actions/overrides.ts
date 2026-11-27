"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { denyUnless, EVALUATOR_OR_ADMIN } from "@/lib/auth/guard";
import { getPersona } from "@/lib/persona";
import { OVERRIDE_REASON_MAX } from "@/lib/scoring/overrides";
import {
  clearScoreOverride,
  OverrideRejected,
  overrideScore,
  ScorecardNotFound,
} from "@/lib/scoring/service";
import { sessionIdParamSchema } from "@/lib/session/schemas";

const componentSchema = z.enum([
  "prompt_quality",
  "prompt_improvement",
  "test_cases",
  "debug_test_cases",
]);

const overrideSchema = z.object({
  sessionId: sessionIdParamSchema,
  component: componentSchema,
  value: z.number().int(),
  reason: z.string().max(OVERRIDE_REASON_MAX + 100),
});

export type OverrideResult =
  | { ok: true; totalOverridden: number | null }
  | { ok: false; error: "forbidden" | "invalid_request" | "no_scorecard" }
  | { ok: false; error: "rejected"; message: string };

/** Overrides one component score. Evaluator and admin only; the reason is required. */
export async function overrideComponent(input: unknown): Promise<OverrideResult> {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = overrideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_request" };
  try {
    const record = await overrideScore(parsed.data.sessionId, {
      component: parsed.data.component,
      value: parsed.data.value,
      reason: parsed.data.reason,
      persona: await getPersona(),
    });
    revalidatePath(`/evaluator/sessions/${parsed.data.sessionId}`);
    revalidatePath("/evaluator");
    return { ok: true, totalOverridden: record.totalOverridden };
  } catch (error) {
    if (error instanceof ScorecardNotFound) return { ok: false, error: "no_scorecard" };
    if (error instanceof OverrideRejected) {
      return { ok: false, error: "rejected", message: error.message };
    }
    throw error;
  }
}

/** Removes the override on one component. Evaluator and admin only. */
export async function clearComponentOverride(
  sessionId: string,
  component: string,
): Promise<OverrideResult> {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = z
    .object({ sessionId: sessionIdParamSchema, component: componentSchema })
    .safeParse({ sessionId, component });
  if (!parsed.success) return { ok: false, error: "invalid_request" };
  try {
    const record = await clearScoreOverride(parsed.data.sessionId, parsed.data.component);
    revalidatePath(`/evaluator/sessions/${parsed.data.sessionId}`);
    revalidatePath("/evaluator");
    return { ok: true, totalOverridden: record.totalOverridden };
  } catch (error) {
    if (error instanceof ScorecardNotFound) return { ok: false, error: "no_scorecard" };
    throw error;
  }
}
