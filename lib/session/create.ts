import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { challenges, integrityEvents, sessions } from "@/lib/db/schema";
import type { StartSessionInput } from "./schemas";

export type CreateSessionResult =
  | { ok: true; sessionId: string }
  | { ok: false; error: "challenge_not_found" | "language_not_offered" };

/**
 * Creates a Session in the `generating` phase. This module lives in
 * `lib/session` because only the session engine assigns phases.
 */
export async function createSession(
  input: StartSessionInput,
): Promise<CreateSessionResult> {
  const [challenge] = await db
    .select({
      id: challenges.id,
      languages: challenges.languages,
      timeLimitMin: challenges.timeLimitMin,
      tokenBudget: challenges.tokenBudget,
      isPublished: challenges.isPublished,
    })
    .from(challenges)
    .where(eq(challenges.id, input.challengeId))
    .limit(1);
  if (!challenge || !challenge.isPublished) {
    return { ok: false, error: "challenge_not_found" };
  }
  if (!challenge.languages.includes(input.language)) {
    return { ok: false, error: "language_not_offered" };
  }

  const startedAt = new Date();
  const deadlineAt = new Date(startedAt.getTime() + challenge.timeLimitMin * 60_000);

  const sessionId = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(sessions)
      .values({
        challengeId: challenge.id,
        candidateName: input.candidateName,
        candidateEmail: input.candidateEmail,
        language: input.language,
        phase: "generating",
        startedAt,
        deadlineAt,
        seed: randomInt(1, 1_000_000_001),
        currentCode: "",
        tokenBudget: challenge.tokenBudget,
      })
      .returning({ id: sessions.id });
    if (!created) throw new Error("Failed to insert session");
    await tx.insert(integrityEvents).values({
      sessionId: created.id,
      type: "session_start",
      metadata: {},
    });
    return created.id;
  });

  return { ok: true, sessionId };
}
