import { asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  bugTemplates,
  challenges,
  referenceSolutions,
  sessions,
  testCases,
  type BugTransform,
  type JsonValue,
  type RubricWeights,
} from "@/lib/db/schema";
import {
  checklistCount,
  evaluatePublishChecklist,
  type ChecklistInput,
  type ChecklistResult,
} from "./publishChecklist";
import { LANGUAGES, type AdminLanguage } from "./schemas";

export type AdminChallengeRow = {
  id: string;
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  languages: AdminLanguage[];
  timeLimitMin: number;
  tokenBudget: number;
  publicTests: number;
  hiddenTests: number;
  templates: Record<AdminLanguage, number>;
  sessions: number;
  isPublished: boolean;
  updatedAt: string;
  /** Publish checklist count; `stale` when only re-runnable checks fail. */
  checklist: { passed: number; total: number; state: "complete" | "stale" | "failing" };
};

export type AdminTestDto = {
  id: string;
  name: string;
  visibility: "public" | "hidden";
  weight: number;
  /** Pretty-printed JSON text of the args array. */
  args: string;
  /** Pretty-printed JSON text of the expected value. */
  expected: string;
};

export type AdminReferenceDto = {
  language: AdminLanguage;
  code: string;
  lastVerifiedAt: string | null;
  lastVerifiedPassed: boolean | null;
};

export type AdminTemplateDto = {
  id: string;
  language: AdminLanguage;
  key: string;
  title: string;
  description: string;
  transform: BugTransform;
  targetTestNames: string[];
  localizationKeywords: string[];
  lastPreviewFailed: number | null;
};

export type AdminChallengeDetail = {
  id: string;
  title: string;
  slug: string;
  difficulty: "easy" | "medium" | "hard";
  languages: AdminLanguage[];
  timeLimitMin: number;
  tokenBudget: number;
  statementMd: string;
  entry: Record<AdminLanguage, string>;
  rubricWeights: RubricWeights;
  isPublished: boolean;
  updatedAt: string;
  tests: AdminTestDto[];
  references: AdminReferenceDto[];
  templates: AdminTemplateDto[];
  sessionCount: number;
  checklist: ChecklistResult;
};

export function asLanguages(values: string[]): AdminLanguage[] {
  return LANGUAGES.filter((language) => values.includes(language));
}

function readArgs(input: JsonValue): JsonValue[] {
  if (typeof input === "object" && input !== null && !Array.isArray(input) && Array.isArray(input.args)) {
    return input.args;
  }
  return [];
}

export function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}

export async function listAdminChallenges(): Promise<AdminChallengeRow[]> {
  const rows = await db.select().from(challenges).orderBy(desc(challenges.updatedAt));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [tests, templates, sessionCounts] = await Promise.all([
    db
      .select({ challengeId: testCases.challengeId, visibility: testCases.visibility })
      .from(testCases)
      .where(inArray(testCases.challengeId, ids)),
    db
      .select({ challengeId: bugTemplates.challengeId, language: bugTemplates.language })
      .from(bugTemplates)
      .where(inArray(bugTemplates.challengeId, ids)),
    db
      .select({ challengeId: sessions.challengeId, total: count() })
      .from(sessions)
      .where(inArray(sessions.challengeId, ids))
      .groupBy(sessions.challengeId),
  ]);
  const now = new Date();
  const checklists = new Map<string, AdminChallengeRow["checklist"]>();
  for (const row of rows) {
    const parts = await loadChallengeParts(row.id);
    if (!parts) continue;
    const result = evaluatePublishChecklist(checklistInputFrom(parts, now));
    const { passed, total } = checklistCount(result);
    const state = result.passed ? "complete" : result.failing.every((item) => item.stale) ? "stale" : "failing";
    checklists.set(row.id, { passed, total, state });
  }
  return rows.map((row) => {
    const own = tests.filter((test) => test.challengeId === row.id);
    const publicTests = own.filter((test) => test.visibility === "public").length;
    const ownTemplates = templates.filter((template) => template.challengeId === row.id);
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      difficulty: row.difficulty,
      languages: asLanguages(row.languages),
      timeLimitMin: row.timeLimitMin,
      tokenBudget: row.tokenBudget,
      publicTests,
      hiddenTests: own.length - publicTests,
      templates: {
        python: ownTemplates.filter((template) => template.language === "python").length,
        javascript: ownTemplates.filter((template) => template.language === "javascript").length,
      },
      sessions: sessionCounts.find((entry) => entry.challengeId === row.id)?.total ?? 0,
      isPublished: row.isPublished,
      updatedAt: row.updatedAt.toISOString(),
      checklist: checklists.get(row.id) ?? { passed: 0, total: 0, state: "failing" },
    };
  });
}

type Loaded = {
  challenge: typeof challenges.$inferSelect;
  tests: Array<typeof testCases.$inferSelect>;
  references: Array<typeof referenceSolutions.$inferSelect>;
  templates: Array<typeof bugTemplates.$inferSelect>;
};

export async function loadChallengeParts(challengeId: string): Promise<Loaded | null> {
  const [challenge] = await db.select().from(challenges).where(eq(challenges.id, challengeId)).limit(1);
  if (!challenge) return null;
  const [tests, references, templates] = await Promise.all([
    db.select().from(testCases).where(eq(testCases.challengeId, challengeId)).orderBy(asc(testCases.orderIndex)),
    db.select().from(referenceSolutions).where(eq(referenceSolutions.challengeId, challengeId)),
    db.select().from(bugTemplates).where(eq(bugTemplates.challengeId, challengeId)).orderBy(asc(bugTemplates.createdAt), asc(bugTemplates.key)),
  ]);
  return { challenge, tests, references, templates };
}

export function checklistInputFrom(parts: Loaded, now: Date = new Date()): ChecklistInput {
  const { challenge } = parts;
  return {
    now,
    statementMd: challenge.statementMd,
    languages: asLanguages(challenge.languages),
    entry: challenge.functionSignature,
    tests: parts.tests.map((test) => ({ visibility: test.visibility })),
    references: parts.references.map((reference) => ({
      language: reference.language,
      lastVerifiedAt: reference.lastVerifiedAt,
      lastVerifiedPassed: reference.lastVerifiedPassed,
    })),
    templates: parts.templates.map((template) => ({
      language: template.language,
      key: template.key,
      lastPreviewFailed: template.lastPreviewFailed,
    })),
    rubricWeights: challenge.rubricWeights,
  };
}

export async function getChecklist(challengeId: string): Promise<ChecklistResult | null> {
  const parts = await loadChallengeParts(challengeId);
  return parts ? evaluatePublishChecklist(checklistInputFrom(parts)) : null;
}

export async function getSessionCount(challengeId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(sessions).where(eq(sessions.challengeId, challengeId));
  return row?.total ?? 0;
}

export async function getAdminChallenge(challengeId: string): Promise<AdminChallengeDetail | null> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return null;
  const { challenge } = parts;
  return {
    id: challenge.id,
    title: challenge.title,
    slug: challenge.slug,
    difficulty: challenge.difficulty,
    languages: asLanguages(challenge.languages),
    timeLimitMin: challenge.timeLimitMin,
    tokenBudget: challenge.tokenBudget,
    statementMd: challenge.statementMd,
    entry: challenge.functionSignature,
    rubricWeights: challenge.rubricWeights,
    isPublished: challenge.isPublished,
    updatedAt: challenge.updatedAt.toISOString(),
    tests: parts.tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      args: pretty(readArgs(test.inputJson)),
      expected: pretty(test.expectedJson),
    })),
    references: parts.references.map((reference) => ({
      language: reference.language,
      code: reference.code,
      lastVerifiedAt: reference.lastVerifiedAt?.toISOString() ?? null,
      lastVerifiedPassed: reference.lastVerifiedPassed,
    })),
    templates: parts.templates.map((template) => ({
      id: template.id,
      language: template.language,
      key: template.key,
      title: template.title,
      description: template.description,
      transform: template.transform,
      targetTestNames: template.targetTestNames,
      localizationKeywords: template.localizationKeywords,
      lastPreviewFailed: template.lastPreviewFailed,
    })),
    sessionCount: await getSessionCount(challengeId),
    checklist: evaluatePublishChecklist(checklistInputFrom(parts)),
  };
}
