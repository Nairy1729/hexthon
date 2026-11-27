import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { integrityEvents, scorecards } from "@/lib/db/schema";
import { getScorecardView } from "@/lib/scoring/service";
import type { ScorecardView } from "@/lib/scoring/view";
import { generateShareToken, isShareActive, isWellFormedToken, shareExpiry } from "./token";

export type ShareState = { active: boolean; expiresAt: string | null };

/** Whether a scorecard currently has a live link. Never returns the token. */
export async function getShareState(sessionId: string, now = new Date()): Promise<ShareState> {
  const [row] = await db
    .select({ token: scorecards.shareToken, expiresAt: scorecards.shareExpiresAt })
    .from(scorecards)
    .where(eq(scorecards.sessionId, sessionId))
    .limit(1);
  const active = Boolean(row?.token) && isShareActive(row?.expiresAt ?? null, now);
  return { active, expiresAt: active ? (row?.expiresAt?.toISOString() ?? null) : null };
}

/** Creates (or replaces) the link for a completed scorecard. Null when there is nothing to share yet. */
export async function createShareLink(
  sessionId: string,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date } | null> {
  const token = generateShareToken();
  const expiresAt = shareExpiry(now);
  const updated = await db
    .update(scorecards)
    .set({ shareToken: token, shareExpiresAt: expiresAt })
    .where(and(eq(scorecards.sessionId, sessionId), eq(scorecards.status, "completed")))
    .returning({ id: scorecards.id });
  return updated.length > 0 ? { token, expiresAt } : null;
}

export async function revokeShareLink(sessionId: string): Promise<void> {
  await db
    .update(scorecards)
    .set({ shareToken: null, shareExpiresAt: null })
    .where(eq(scorecards.sessionId, sessionId));
}

/**
 * Resolves a link to the candidate's redacted scorecard and records one
 * `scorecard_viewed` event with audience `share`. Null for an unknown,
 * revoked, expired or malformed token; the caller answers 404 for all four so
 * nothing about a token's history leaks.
 */
export async function viewSharedScorecard(token: string, now = new Date()): Promise<ScorecardView | null> {
  if (!isWellFormedToken(token)) return null;
  const [row] = await db
    .select({ sessionId: scorecards.sessionId, expiresAt: scorecards.shareExpiresAt })
    .from(scorecards)
    .where(eq(scorecards.shareToken, token))
    .limit(1);
  if (!row || !isShareActive(row.expiresAt, now)) return null;
  const view = await getScorecardView(row.sessionId, "candidate");
  if (!view) return null;
  await db.insert(integrityEvents).values({
    sessionId: row.sessionId,
    type: "scorecard_viewed",
    metadata: { audience: "share" },
  });
  return view;
}
