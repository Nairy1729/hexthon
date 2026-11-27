import { count, countDistinct, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { bugTemplates, challenges, scorecards, testCases } from "@/lib/db/schema";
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
