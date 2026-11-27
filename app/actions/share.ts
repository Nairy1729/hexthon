"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { denyUnless, EVALUATOR_OR_ADMIN } from "@/lib/auth/guard";
import { createShareLink, getShareState, revokeShareLink } from "@/lib/share/service";
import { shareUrl } from "@/lib/share/token";
import { sessionIdParamSchema } from "@/lib/session/schemas";

const idSchema = z.object({ sessionId: sessionIdParamSchema });

/** Creates a 7-day candidate-view link. The URL is returned once to the evaluator and never logged. */
export async function createShareLinkAction(sessionId: string) {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = idSchema.safeParse({ sessionId });
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  const created = await createShareLink(parsed.data.sessionId);
  if (!created) return { ok: false as const, error: "not_scored" as const };
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const proto = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return {
    ok: true as const,
    url: shareUrl(`${proto}://${host}`, created.token),
    expiresAt: created.expiresAt.toISOString(),
  };
}

export async function revokeShareLinkAction(sessionId: string) {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = idSchema.safeParse({ sessionId });
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  await revokeShareLink(parsed.data.sessionId);
  return { ok: true as const };
}

export async function getShareStateAction(sessionId: string) {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const parsed = idSchema.safeParse({ sessionId });
  if (!parsed.success) return { ok: false as const, error: "invalid_request" as const };
  return { ok: true as const, ...(await getShareState(parsed.data.sessionId)) };
}
