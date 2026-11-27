import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  challenges,
  integrityEvents,
  promptTurns,
  scorecards,
  sessions,
} from "@/lib/db/schema";
import { effectiveComponents, overriddenTotal } from "@/lib/scoring/overrides";
import { dateRange, type EvaluatorFilters } from "./filters";
import type { ComponentValues, DashboardData, DashboardRow, ScoreStatus } from "./types";

function conditions(filters: EvaluatorFilters): SQL | undefined {
  const list: SQL[] = [];
  if (filters.challenge) list.push(eq(sessions.challengeId, filters.challenge));
  if (filters.language) list.push(eq(sessions.language, filters.language));
  if (filters.phase) list.push(eq(sessions.phase, filters.phase));
  if (filters.scored === "scored") list.push(eq(scorecards.status, "completed"));
  if (filters.scored === "unscored") {
    list.push(or(isNull(scorecards.id), sql`${scorecards.status} <> 'completed'`) as SQL);
  }
  const range = dateRange(filters);
  if (range.from) list.push(gte(sessions.createdAt, range.from));
  if (range.to) list.push(lte(sessions.createdAt, range.to));
  if (filters.q) {
    const pattern = `%${filters.q.replace(/[%_\\]/g, "\\$&")}%`;
    list.push(or(ilike(sessions.candidateName, pattern), ilike(sessions.candidateEmail, pattern)) as SQL);
  }
  return list.length === 0 ? undefined : and(...list);
}

const COMPONENT_KEYS = {
  prompt_quality: "promptQuality",
  prompt_improvement: "promptImprovement",
  test_cases: "testCases",
  debug_test_cases: "debugTestCases",
} as const;

/** Session ids that match the filters, newest first. Used by the Excel export. */
export async function listSessionIds(filters: EvaluatorFilters): Promise<string[]> {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .innerJoin(challenges, eq(challenges.id, sessions.challengeId))
    .leftJoin(scorecards, eq(scorecards.sessionId, sessions.id))
    .where(conditions(filters))
    .orderBy(desc(sessions.createdAt));
  return rows.map((row) => row.id);
}

export async function getDashboardData(filters: EvaluatorFilters): Promise<DashboardData> {
  const [rows, challengeOptions] = await Promise.all([
    db
      .select({
        session: sessions,
        challengeTitle: challenges.title,
        scorecard: {
          id: scorecards.id,
          status: scorecards.status,
          total: scorecards.total,
          breakdown: scorecards.breakdown,
          tokenEfficiency: scorecards.tokenEfficiency,
          overrides: scorecards.overrides,
        },
      })
      .from(sessions)
      .innerJoin(challenges, eq(challenges.id, sessions.challengeId))
      .leftJoin(scorecards, eq(scorecards.sessionId, sessions.id))
      .where(conditions(filters))
      .orderBy(desc(sessions.createdAt)),
    db.select({ id: challenges.id, title: challenges.title }).from(challenges).orderBy(asc(challenges.title)),
  ]);

  const ids = rows.map((row) => row.session.id);
  const [promptCounts, integrityCounts] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          db
            .select({ sessionId: promptTurns.sessionId, total: count() })
            .from(promptTurns)
            .where(inArray(promptTurns.sessionId, ids))
            .groupBy(promptTurns.sessionId),
          db
            .select({ sessionId: integrityEvents.sessionId, type: integrityEvents.type, total: count() })
            .from(integrityEvents)
            .where(and(inArray(integrityEvents.sessionId, ids), inArray(integrityEvents.type, ["tab_blur", "paste", "budget_warning", "autosave"])))
            .groupBy(integrityEvents.sessionId, integrityEvents.type),
        ]);

  const prompts = new Map(promptCounts.map((entry) => [entry.sessionId, entry.total]));
  const integrity = new Map<string, Record<string, number>>();
  for (const entry of integrityCounts) {
    if (entry.type === "autosave" || entry.type === "budget_warning") continue;
    integrity.set(entry.sessionId, { ...(integrity.get(entry.sessionId) ?? {}), [entry.type]: entry.total });
  }

  const dashboardRows: DashboardRow[] = rows.map(({ session, challengeTitle, scorecard }) => {
    const scoreStatus: ScoreStatus = scorecard?.id ? scorecard.status : "none";
    const completed = scorecard?.id && scorecard.status === "completed";
    let components: ComponentValues | null = null;
    let overridden: Array<keyof ComponentValues> = [];
    let correctness: number | null = null;
    let totalOverridden: number | null = null;
    if (completed && scorecard.breakdown) {
      const effective = effectiveComponents(scorecard.breakdown.components, scorecard.overrides);
      components = { promptQuality: 0, promptImprovement: 0, testCases: 0, debugTestCases: 0 };
      for (const item of effective) {
        components[COMPONENT_KEYS[item.key]] = item.score;
        if (item.override) overridden.push(COMPONENT_KEYS[item.key]);
      }
      totalOverridden = overriddenTotal(scorecard.breakdown.components, scorecard.overrides);
      const raw = scorecard.breakdown.meta.rawScores;
      correctness = (raw.test_cases?.score ?? 0) + (raw.debug_test_cases?.score ?? 0);
    } else {
      overridden = [];
    }
    const hadDefect = session.injectedBugTemplateId !== null || session.injectionRunId !== null;
    return {
      sessionId: session.id,
      candidateName: session.candidateName,
      candidateEmail: session.candidateEmail,
      isSynthetic: session.isSynthetic,
      challengeId: session.challengeId,
      challengeTitle,
      language: session.language,
      phase: session.phase,
      startedAt: session.startedAt?.toISOString() ?? null,
      submittedAt: session.submittedAt?.toISOString() ?? null,
      scoreStatus,
      total: completed ? scorecard.total : null,
      totalOverridden,
      components,
      overriddenComponents: overridden,
      correctness,
      tokensUsed: session.tokensUsed,
      tokenBudget: session.tokenBudget,
      savingsPct: completed ? scorecard.tokenEfficiency.savingsPct : null,
      promptCount: prompts.get(session.id) ?? 0,
      defectFixed: hadDefect ? session.debugResolvedAt !== null : null,
      integrity: integrity.get(session.id) ?? {},
    };
  });

  return { rows: dashboardRows, challenges: challengeOptions };
}
