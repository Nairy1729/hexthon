import { count, countDistinct, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { bugTemplates, challenges, scorecards, sessions, testCases } from "@/lib/db/schema";
import { TECHNIQUE_KEYS } from "@/lib/tokens/types";

export type LandingStats = {
  publishedChallenges: number;
  scoredSessions: number;
  bugTemplates: number;
  testsPerChallenge: number;
  defectTemplateKeys: number;
  contextTechniques: number;
  scoredCriteria: number;
};

/** The four numbers `GET /api/stats` answers with, and the hero stats line shows. */
export const publicStatsSchema = z.object({
  publishedChallenges: z.number().int().min(0),
  scoredSessions: z.number().int().min(0),
  defectTemplates: z.number().int().min(0),
  scoredCriteria: z.number().int().min(0),
});
export type PublicStats = z.infer<typeof publicStatsSchema>;

export function toPublicStats(stats: LandingStats): PublicStats {
  return publicStatsSchema.parse({
    publishedChallenges: stats.publishedChallenges,
    scoredSessions: stats.scoredSessions,
    defectTemplates: stats.defectTemplateKeys,
    scoredCriteria: stats.scoredCriteria,
  });
}

/**
 * The live numbers on the landing page, read from the seeded database. Null
 * when the database cannot be reached: the page still renders, with dashes.
 */
export async function getLandingStats(): Promise<LandingStats | null> {
  try {
    const [published] = await db.select({ n: count() }).from(challenges).where(eq(challenges.isPublished, true));
    const [scored] = await db.select({ n: count() }).from(scorecards).where(eq(scorecards.status, "completed"));
    const [templates] = await db.select({ n: count(), keys: countDistinct(bugTemplates.key) }).from(bugTemplates);
    const [tests] = await db.select({ n: count() }).from(testCases);
    const [latest] = await db
      .select({ breakdown: scorecards.breakdown })
      .from(scorecards)
      .where(eq(scorecards.status, "completed"))
      .orderBy(desc(scorecards.computedAt))
      .limit(1);
    const challengeCount = published?.n ?? 0;
    return {
      publishedChallenges: challengeCount,
      scoredSessions: scored?.n ?? 0,
      bugTemplates: templates?.n ?? 0,
      testsPerChallenge: challengeCount > 0 ? Math.round((tests?.n ?? 0) / challengeCount) : 0,
      defectTemplateKeys: templates?.keys ?? 0,
      contextTechniques: TECHNIQUE_KEYS.length,
      scoredCriteria: latest?.breakdown?.components.reduce((sum, component) => sum + component.criteria.length, 0) ?? 0,
    };
  } catch {
    return null;
  }
}

export const DEMO_PRIYA_EMAIL = "priya.natarajan@synthetic.verdict";
export const DEMO_DANIEL_EMAIL = "daniel.okafor@synthetic.verdict";

/** The session ids behind the "Same challenge, different prompts" comparison link, or null when either is missing. */
export async function getDemoCompareIds(): Promise<{ priya: string; daniel: string } | null> {
  try {
    const rows = await db
      .select({ id: sessions.id, email: sessions.candidateEmail })
      .from(sessions)
      .where(inArray(sessions.candidateEmail, [DEMO_PRIYA_EMAIL, DEMO_DANIEL_EMAIL]));
    const priya = rows.find((row) => row.email === DEMO_PRIYA_EMAIL)?.id;
    const daniel = rows.find((row) => row.email === DEMO_DANIEL_EMAIL)?.id;
    return priya && daniel ? { priya, daniel } : null;
  } catch {
    return null;
  }
}
