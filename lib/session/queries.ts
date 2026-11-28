import { and, asc, count, eq, sql } from "drizzle-orm";
import { summaryLine } from "./summary-text";
import { redactCodeBlocks } from "@/lib/ai/extract";
import { getDebugState, getLockState, type DebugStateDto } from "./debug";
import { buildHistory, type HistoryEntry } from "./history";
import { lockReasonFor, type LockReason } from "./locks";
import { computeTimeUsedSec, pickBestRun, type RunBrief } from "./summary";
import { db } from "@/lib/db";
import {
  bugTemplates,
  challenges,
  executionRuns,
  integrityEvents,
  promptTurns,
  referenceSolutions,
  sessions,
  testCases,
  type JsonValue,
} from "@/lib/db/schema";

type Language = "python" | "javascript";

/** A public test as the candidate client may see it. Never carries hidden data. */
export type PublicTestDto = {
  id: string;
  name: string;
  args: JsonValue[];
  expected: JsonValue;
  orderIndex: number;
};

export type SessionDto = {
  id: string;
  phase: (typeof sessions.$inferSelect)["phase"];
  language: Language;
  candidateName: string;
  startedAt: string | null;
  deadlineAt: string | null;
  tokenBudget: number;
  tokensUsed: number;
  currentCode: string;
};

export type ChallengeDto = {
  id: string;
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  statementMd: string;
  languages: Language[];
  timeLimitMin: number;
  tokenBudget: number;
};

export type SessionWithChallenge = {
  session: SessionDto;
  challenge: ChallengeDto;
  publicTests: PublicTestDto[];
  hiddenTestCount: number;
  /** Null until a defect has been injected. */
  debug: DebugStateDto | null;
};

function toLanguages(values: string[]): Language[] {
  return values.filter(
    (value): value is Language => value === "python" || value === "javascript",
  );
}

function readArgs(input: JsonValue): JsonValue[] {
  if (
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    Array.isArray(input.args)
  ) {
    return input.args;
  }
  return [];
}

/**
 * Hidden test inputs and expected values are never selected here. Only the
 * number of hidden tests is returned.
 */
export async function getSessionWithChallenge(
  sessionId: string,
): Promise<SessionWithChallenge | null> {
  const [row] = await db
    .select({
      id: sessions.id,
      phase: sessions.phase,
      language: sessions.language,
      candidateName: sessions.candidateName,
      startedAt: sessions.startedAt,
      deadlineAt: sessions.deadlineAt,
      tokenBudget: sessions.tokenBudget,
      tokensUsed: sessions.tokensUsed,
      currentCode: sessions.currentCode,
      challengeId: challenges.id,
      title: challenges.title,
      slug: challenges.slug,
      difficulty: challenges.difficulty,
      statementMd: challenges.statementMd,
      languages: challenges.languages,
      timeLimitMin: challenges.timeLimitMin,
      challengeTokenBudget: challenges.tokenBudget,
    })
    .from(sessions)
    .innerJoin(challenges, eq(challenges.id, sessions.challengeId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) return null;

  const publicRows = await db
    .select({
      id: testCases.id,
      name: testCases.name,
      inputJson: testCases.inputJson,
      expectedJson: testCases.expectedJson,
      orderIndex: testCases.orderIndex,
    })
    .from(testCases)
    .where(
      and(
        eq(testCases.challengeId, row.challengeId),
        eq(testCases.visibility, "public"),
      ),
    )
    .orderBy(asc(testCases.orderIndex));

  const [hidden] = await db
    .select({ value: count() })
    .from(testCases)
    .where(
      and(
        eq(testCases.challengeId, row.challengeId),
        eq(testCases.visibility, "hidden"),
      ),
    );

  return {
    session: {
      id: row.id,
      phase: row.phase,
      language: row.language,
      candidateName: row.candidateName,
      startedAt: row.startedAt?.toISOString() ?? null,
      deadlineAt: row.deadlineAt?.toISOString() ?? null,
      tokenBudget: row.tokenBudget,
      tokensUsed: row.tokensUsed,
      currentCode: row.currentCode,
    },
    challenge: {
      id: row.challengeId,
      title: row.title,
      slug: row.slug,
      difficulty: row.difficulty,
      statementMd: row.statementMd,
      languages: toLanguages(row.languages),
      timeLimitMin: row.timeLimitMin,
      tokenBudget: row.challengeTokenBudget,
    },
    publicTests: publicRows.map((test) => ({
      id: test.id,
      name: test.name,
      args: readArgs(test.inputJson),
      expected: test.expectedJson,
      orderIndex: test.orderIndex,
    })),
    hiddenTestCount: hidden?.value ?? 0,
    debug: await getDebugState(sessionId),
  };
}

export type SessionStateDto = Pick<
  SessionDto,
  "id" | "phase" | "tokensUsed" | "tokenBudget"
> & { debug: DebugStateDto | null };

export async function getSessionState(
  sessionId: string,
): Promise<SessionStateDto | null> {
  const [row] = await db
    .select({
      id: sessions.id,
      phase: sessions.phase,
      tokensUsed: sessions.tokensUsed,
      tokenBudget: sessions.tokenBudget,
    })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) return null;
  return { ...row, debug: await getDebugState(sessionId) };
}

export type ChallengeListItem = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  difficulty: "easy" | "medium" | "hard";
  languages: Language[];
  timeLimitMin: number;
  tokenBudget: number;
  publicTestCount: number;
  hiddenTestCount: number;
};

export async function listPublishedChallenges(): Promise<ChallengeListItem[]> {
  const rows = await db
    .select({
      id: challenges.id,
      title: challenges.title,
      slug: challenges.slug,
      statementMd: challenges.statementMd,
      difficulty: challenges.difficulty,
      languages: challenges.languages,
      timeLimitMin: challenges.timeLimitMin,
      tokenBudget: challenges.tokenBudget,
      publicTestCount: sql<number>`count(*) filter (where ${testCases.visibility} = 'public')`.mapWith(
        Number,
      ),
      hiddenTestCount: sql<number>`count(*) filter (where ${testCases.visibility} = 'hidden')`.mapWith(
        Number,
      ),
    })
    .from(challenges)
    .leftJoin(testCases, eq(testCases.challengeId, challenges.id))
    .where(eq(challenges.isPublished, true))
    .groupBy(challenges.id)
    .orderBy(asc(challenges.title));
  return rows.map(({ statementMd, ...row }) => ({
    ...row,
    summary: summaryLine(statementMd),
    languages: toLanguages(row.languages),
  }));
}

export type TurnDto = {
  id: string;
  turnIndex: number;
  phase: (typeof sessions.$inferSelect)["phase"];
  prompt: string;
  responseText: string;
  codeSnapshot: string;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
  /** Gate mode for the reply. Null on turns stored before the gate. */
  assistantMode: "clarify" | "partial" | "full" | null;
  /** True when the code is withheld because the turn predates the injected defect. */
  locked: boolean;
  lockReason: LockReason | null;
  /** True when a locked turn had code that is now withheld. */
  codeHidden: boolean;
};

export async function listTurns(sessionId: string): Promise<TurnDto[]> {
  const lock = await getLockState(sessionId);
  const rows = await db
    .select({
      id: promptTurns.id,
      turnIndex: promptTurns.turnIndex,
      phase: promptTurns.phase,
      prompt: promptTurns.prompt,
      responseText: promptTurns.responseText,
      codeSnapshot: promptTurns.codeSnapshot,
      promptTokens: promptTurns.promptTokens,
      completionTokens: promptTurns.completionTokens,
      createdAt: promptTurns.createdAt,
      assistantMode: promptTurns.assistantMode,
    })
    .from(promptTurns)
    .where(eq(promptTurns.sessionId, sessionId))
    .orderBy(asc(promptTurns.turnIndex));
  return rows.map((row) => {
    const lockReason = lockReasonFor(row.createdAt, lock);
    const common = { ...row, createdAt: row.createdAt.toISOString() };
    if (!lockReason) {
      return { ...common, locked: false, lockReason: null, codeHidden: false };
    }
    return {
      ...common,
      // The reply text carries code too, so its fences are withheld along with the snapshot.
      responseText: redactCodeBlocks(row.responseText, ""),
      codeSnapshot: "",
      locked: true,
      lockReason,
      codeHidden: row.codeSnapshot !== "",
    };
  });
}

export type GenerationContext = {
  session: {
    id: string;
    phase: (typeof sessions.$inferSelect)["phase"];
    language: Language;
    tokenBudget: number;
    tokensUsed: number;
    /** The last saved editor code. */
    currentCode: string;
  };
  challenge: {
    id: string;
    slug: string;
    title: string;
    statementMd: string;
    functionSignature: { python: string; javascript: string };
  };
};

/** Server-only. Selects only what the prompt needs; no test data. */
export async function getGenerationContext(
  sessionId: string,
): Promise<GenerationContext | null> {
  const [row] = await db
    .select({
      id: sessions.id,
      phase: sessions.phase,
      language: sessions.language,
      tokenBudget: sessions.tokenBudget,
      tokensUsed: sessions.tokensUsed,
      currentCode: sessions.currentCode,
      challengeId: challenges.id,
      slug: challenges.slug,
      title: challenges.title,
      statementMd: challenges.statementMd,
      functionSignature: challenges.functionSignature,
    })
    .from(sessions)
    .innerJoin(challenges, eq(challenges.id, sessions.challengeId))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row) return null;
  return {
    session: {
      id: row.id,
      phase: row.phase,
      language: row.language,
      tokenBudget: row.tokenBudget,
      tokensUsed: row.tokensUsed,
      currentCode: row.currentCode,
    },
    challenge: {
      id: row.challengeId,
      slug: row.slug,
      title: row.title,
      statementMd: row.statementMd,
      functionSignature: row.functionSignature,
    },
  };
}

export type PriorTurnRow = { prompt: string; responseText: string };

export async function listPriorTurns(
  sessionId: string,
): Promise<PriorTurnRow[]> {
  return db
    .select({
      prompt: promptTurns.prompt,
      responseText: promptTurns.responseText,
    })
    .from(promptTurns)
    .where(eq(promptTurns.sessionId, sessionId))
    .orderBy(asc(promptTurns.turnIndex));
}

export type MockSource = {
  referenceCode: string | null;
  bugTemplates: Array<{
    key: string;
    transform: (typeof bugTemplates.$inferSelect)["transform"];
  }>;
};

/** Reference solution and bug templates for the MOCK_AI provider. */
export async function getMockSource(
  challengeId: string,
  language: Language,
): Promise<MockSource> {
  const [reference] = await db
    .select({ code: referenceSolutions.code })
    .from(referenceSolutions)
    .where(
      and(
        eq(referenceSolutions.challengeId, challengeId),
        eq(referenceSolutions.language, language),
      ),
    )
    .limit(1);
  const templates = await db
    .select({ key: bugTemplates.key, transform: bugTemplates.transform })
    .from(bugTemplates)
    .where(
      and(
        eq(bugTemplates.challengeId, challengeId),
        eq(bugTemplates.language, language),
      ),
    )
    .orderBy(asc(bugTemplates.createdAt), asc(bugTemplates.key));
  return { referenceCode: reference?.code ?? null, bugTemplates: templates };
}

export type SessionSummary = {
  turns: TurnDto[];
  /** Oldest first. */
  runs: RunBrief[];
  /** Most passed tests; the latest run wins ties. */
  bestRun: RunBrief | null;
  timeUsedSec: number;
  tokensUsed: number;
  tokenBudget: number;
  phase: (typeof sessions.$inferSelect)["phase"];
  integrityCounts: Record<string, number>;
  /** Null when no defect was injected. */
  debug: DebugStateDto | null;
};

/** Counts and the candidate's own prompts only. No hidden test data. */
export async function getSessionSummary(
  sessionId: string,
): Promise<SessionSummary | null> {
  const [session] = await db
    .select({
      phase: sessions.phase,
      startedAt: sessions.startedAt,
      deadlineAt: sessions.deadlineAt,
      submittedAt: sessions.submittedAt,
      tokensUsed: sessions.tokensUsed,
      tokenBudget: sessions.tokenBudget,
    })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) return null;

  const turns = await listTurns(sessionId);
  const runRows = await db
    .select({
      id: executionRuns.id,
      status: executionRuns.status,
      passedCount: executionRuns.passedCount,
      totalCount: executionRuns.totalCount,
      durationMs: executionRuns.durationMs,
      createdAt: executionRuns.createdAt,
    })
    .from(executionRuns)
    // The post-injection baseline is the platform's run, not the candidate's.
    .where(
      and(
        eq(executionRuns.sessionId, sessionId),
        eq(executionRuns.isInjectionBaseline, false),
      ),
    )
    .orderBy(asc(executionRuns.createdAt));
  const runs: RunBrief[] = runRows.map((row, index) => ({
    id: row.id,
    runNumber: index + 1,
    status: row.status,
    passedCount: row.passedCount,
    totalCount: row.totalCount,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  }));

  const countRows = await db
    .select({ type: integrityEvents.type, value: count() })
    .from(integrityEvents)
    .where(eq(integrityEvents.sessionId, sessionId))
    .groupBy(integrityEvents.type);
  const integrityCounts: Record<string, number> = {};
  for (const row of countRows) integrityCounts[row.type] = row.value;

  return {
    turns,
    runs,
    bestRun: pickBestRun(runs),
    timeUsedSec: computeTimeUsedSec({ ...session, now: new Date() }),
    tokensUsed: session.tokensUsed,
    tokenBudget: session.tokenBudget,
    phase: session.phase,
    integrityCounts,
    debug: await getDebugState(sessionId),
  };
}

/**
 * The revision history: prompts, finished runs (with the code that was run),
 * and phase changes, newest first.
 */
export async function getSessionHistory(
  sessionId: string,
): Promise<HistoryEntry[] | null> {
  const [session] = await db
    .select({ startedAt: sessions.startedAt })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) return null;
  const lock = await getLockState(sessionId);

  const turnRows = await db
    .select({
      id: promptTurns.id,
      turnIndex: promptTurns.turnIndex,
      prompt: promptTurns.prompt,
      codeSnapshot: promptTurns.codeSnapshot,
      promptTokens: promptTurns.promptTokens,
      completionTokens: promptTurns.completionTokens,
      createdAt: promptTurns.createdAt,
      assistantMode: promptTurns.assistantMode,
    })
    .from(promptTurns)
    .where(eq(promptTurns.sessionId, sessionId))
    .orderBy(asc(promptTurns.turnIndex));
  const runRows = await db
    .select({
      id: executionRuns.id,
      status: executionRuns.status,
      passedCount: executionRuns.passedCount,
      totalCount: executionRuns.totalCount,
      durationMs: executionRuns.durationMs,
      code: executionRuns.code,
      isInjectionBaseline: executionRuns.isInjectionBaseline,
      createdAt: executionRuns.createdAt,
    })
    .from(executionRuns)
    .where(eq(executionRuns.sessionId, sessionId))
    .orderBy(asc(executionRuns.createdAt));
  const eventRows = await db
    .select({
      id: integrityEvents.id,
      type: integrityEvents.type,
      createdAt: integrityEvents.createdAt,
    })
    .from(integrityEvents)
    .where(eq(integrityEvents.sessionId, sessionId))
    .orderBy(asc(integrityEvents.createdAt));

  return buildHistory({
    startedAt: session.startedAt,
    turns: turnRows,
    runs: runRows,
    events: eventRows,
    lock,
  });
}
