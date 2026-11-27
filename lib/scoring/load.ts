import { asc, eq } from "drizzle-orm";
import type {
  bugTemplates,
  challenges,
  executionRuns,
  integrityEvents,
  promptTurns,
  sessions,
  testCases,
  tokenLedger,
} from "@/lib/db/schema";
import { computeTimeUsedSec } from "@/lib/session/summary";
import { buildRedactionContext, type RedactionContext } from "./redact";
import type {
  ScoringInput,
  ScoringLedgerRow,
  ScoringRun,
  ScoringTemplate,
} from "./types";

export type RawScoringRows = {
  session: typeof sessions.$inferSelect;
  challenge: typeof challenges.$inferSelect;
  testCases: Array<typeof testCases.$inferSelect>;
  turns: Array<typeof promptTurns.$inferSelect>;
  runs: Array<typeof executionRuns.$inferSelect>;
  template: typeof bugTemplates.$inferSelect | null;
  events: Array<typeof integrityEvents.$inferSelect>;
  ledger: Array<typeof tokenLedger.$inferSelect>;
  now: Date;
};

function weightedScoreOf(results: ScoringRun["results"]): number {
  const total = results.reduce((sum, result) => sum + result.weight, 0);
  if (total === 0) return 0;
  const passed = results.reduce((sum, result) => sum + (result.passed ? result.weight : 0), 0);
  return passed / total;
}

/** Pure mapping from the stored rows to what scoring reads. */
export function toScoringInput(raw: RawScoringRows): ScoringInput {
  const { session, challenge } = raw;

  const finished = [...raw.runs]
    .filter((run) => run.status !== "queued" && run.status !== "running")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const runs: ScoringRun[] = finished.map((run, index) => ({
    id: run.id,
    runNumber: index + 1,
    phase: run.phase,
    isInjectionBaseline: run.isInjectionBaseline,
    status: run.status,
    code: run.code,
    results: run.results,
    passedCount: run.passedCount,
    totalCount: run.totalCount,
    publicPassed: run.publicPassed,
    hiddenPassed: run.hiddenPassed,
    weightedScore: weightedScoreOf(run.results),
    durationMs: run.durationMs,
    createdAt: run.createdAt,
  }));

  const template: ScoringTemplate | null = raw.template
    ? {
        key: raw.template.key,
        title: raw.template.title,
        description: raw.template.description,
        localizationKeywords: raw.template.localizationKeywords,
      }
    : null;

  const ledger: ScoringLedgerRow[] = raw.ledger.map((row) => ({
    promptTurnId: row.promptTurnId,
    rawTokensEstimated: row.rawTokensEstimated,
    cachedTokens: row.cachedTokens,
    techniques: row.techniques,
    contextBreakdown: row.contextBreakdown,
    rawBreakdown: row.rawBreakdown,
    requestType: row.requestType,
    billableToCandidate: row.billableToCandidate,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    actualTokens: row.actualTokens,
    savedTokens: row.savedTokens,
    estimatedCostUsd: Number(row.estimatedCostUsd),
  }));

  return {
    session: {
      id: session.id,
      candidateName: session.candidateName,
      language: session.language,
      phase: session.phase,
      startedAt: session.startedAt,
      deadlineAt: session.deadlineAt,
      submittedAt: session.submittedAt,
      debugStartedAt: session.debugStartedAt,
      debugResolvedAt: session.debugResolvedAt,
      tokenBudget: session.tokenBudget,
      tokensUsed: session.tokensUsed,
      timeUsedSec: computeTimeUsedSec({
        phase: session.phase,
        startedAt: session.startedAt,
        submittedAt: session.submittedAt,
        deadlineAt: session.deadlineAt,
        now: raw.now,
      }),
      preInjectionCode: session.preInjectionCode,
    },
    challenge: {
      id: challenge.id,
      title: challenge.title,
      slug: challenge.slug,
      difficulty: challenge.difficulty,
      statementMd: challenge.statementMd,
      functionSignature: challenge.functionSignature,
      rubricWeights: challenge.rubricWeights,
      tokenBudget: challenge.tokenBudget,
    },
    testCases: [...raw.testCases]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((test) => ({
        id: test.id,
        name: test.name,
        visibility: test.visibility,
        weight: test.weight,
        orderIndex: test.orderIndex,
      })),
    turns: [...raw.turns]
      .sort((a, b) => a.turnIndex - b.turnIndex)
      .map((turn) => ({
        id: turn.id,
        hintsShown: turn.hintsShown,
        turnIndex: turn.turnIndex,
        phase: turn.phase,
        prompt: turn.prompt,
        responseText: turn.responseText,
        assistantMode: turn.assistantMode ?? null,
        promptTokens: turn.promptTokens,
        completionTokens: turn.completionTokens,
        createdAt: turn.createdAt,
      })),
    runs,
    injectedTemplate: template,
    integrityEvents: [...raw.events]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((event) => ({
        id: event.id,
        type: event.type,
        metadata: event.metadata,
        createdAt: event.createdAt,
      })),
    ledger,
  };
}

/** Reads everything scoring needs for one session. Null when the session does not exist. */
export async function loadScoringInput(sessionId: string): Promise<ScoringInput | null> {
  const [{ db }, schema] = await Promise.all([import("@/lib/db"), import("@/lib/db/schema")]);
  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.id, sessionId))
    .limit(1);
  if (!session) return null;

  const [challenge] = await db
    .select()
    .from(schema.challenges)
    .where(eq(schema.challenges.id, session.challengeId))
    .limit(1);
  if (!challenge) return null;

  const [tests, turns, runs, events, ledger, template] = await Promise.all([
    db.select().from(schema.testCases).where(eq(schema.testCases.challengeId, challenge.id)),
    db
      .select()
      .from(schema.promptTurns)
      .where(eq(schema.promptTurns.sessionId, sessionId))
      .orderBy(asc(schema.promptTurns.turnIndex)),
    db
      .select()
      .from(schema.executionRuns)
      .where(eq(schema.executionRuns.sessionId, sessionId))
      .orderBy(asc(schema.executionRuns.createdAt)),
    db
      .select()
      .from(schema.integrityEvents)
      .where(eq(schema.integrityEvents.sessionId, sessionId))
      .orderBy(asc(schema.integrityEvents.createdAt)),
    db.select().from(schema.tokenLedger).where(eq(schema.tokenLedger.sessionId, sessionId)),
    session.injectedBugTemplateId
      ? db
          .select()
          .from(schema.bugTemplates)
          .where(eq(schema.bugTemplates.id, session.injectedBugTemplateId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  return toScoringInput({
    session,
    challenge,
    testCases: tests,
    turns,
    runs,
    template,
    events,
    ledger,
    now: new Date(),
  });
}

/** The same context the scorecard view redacts with, without loading prompts or runs. */
export async function loadRedactionContext(sessionId: string): Promise<RedactionContext | null> {
  const [{ db }, schema] = await Promise.all([import("@/lib/db"), import("@/lib/db/schema")]);
  const [session] = await db
    .select({
      challengeId: schema.sessions.challengeId,
      templateId: schema.sessions.injectedBugTemplateId,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, sessionId))
    .limit(1);
  if (!session) return null;
  const tests = await db
    .select()
    .from(schema.testCases)
    .where(eq(schema.testCases.challengeId, session.challengeId));
  const [template] = session.templateId
    ? await db
        .select()
        .from(schema.bugTemplates)
        .where(eq(schema.bugTemplates.id, session.templateId))
        .limit(1)
    : [];
  return buildRedactionContext({
    testCases: tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      orderIndex: test.orderIndex,
    })),
    injectedTemplate: template
      ? {
          key: template.key,
          title: template.title,
          description: template.description,
          localizationKeywords: template.localizationKeywords,
        }
      : null,
  });
}
