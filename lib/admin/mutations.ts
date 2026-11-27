import { and, eq, inArray, like, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  bugTemplates,
  challenges,
  referenceSolutions,
  testCases,
  type JsonValue,
} from "@/lib/db/schema";
import { evaluatePublishChecklist, publishGate, type ChecklistResult } from "./publishChecklist";
import { checklistInputFrom, loadChallengeParts } from "./queries";
import {
  DEFAULT_RUBRIC,
  parseJsonText,
  slugify,
  type BugTemplateInput,
  type DetailsInput,
  type FieldErrors,
  type ReferenceInput,
  type TestRowInput,
} from "./schemas";
import { previewMissingTemplates, verifyReference } from "./verify";

export type SaveFailure =
  | { ok: false; error: "not_found" }
  | { ok: false; error: "invalid"; fields: FieldErrors };

export type SaveSuccess = {
  ok: true;
  id: string;
  updatedAt: string;
  checklist: ChecklistResult;
};

export type SaveResult = SaveSuccess | SaveFailure;

async function finish(challengeId: string): Promise<SaveResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return { ok: false, error: "not_found" };
  return {
    ok: true,
    id: challengeId,
    updatedAt: parts.challenge.updatedAt.toISOString(),
    checklist: evaluatePublishChecklist(checklistInputFrom(parts)),
  };
}

async function touch(challengeId: string): Promise<void> {
  await db.update(challenges).set({ updatedAt: new Date() }).where(eq(challenges.id, challengeId));
}

/** Creates a draft on the first save (id null) or updates the details of an existing challenge. */
export async function saveDetails(id: string | null, input: DetailsInput): Promise<SaveResult> {
  const [clash] = await db
    .select({ id: challenges.id })
    .from(challenges)
    .where(id ? and(eq(challenges.slug, input.slug), ne(challenges.id, id)) : eq(challenges.slug, input.slug))
    .limit(1);
  if (clash) {
    return { ok: false, error: "invalid", fields: { slug: `The slug "${input.slug}" is already used by another challenge` } };
  }
  const values = {
    title: input.title,
    slug: input.slug,
    difficulty: input.difficulty,
    languages: input.languages,
    timeLimitMin: input.timeLimitMin,
    tokenBudget: input.tokenBudget,
    statementMd: input.statementMd,
    functionSignature: { python: input.entry.python, javascript: input.entry.javascript },
    updatedAt: new Date(),
  };
  if (id === null) {
    const [created] = await db
      .insert(challenges)
      .values({ ...values, rubricWeights: DEFAULT_RUBRIC, isPublished: false })
      .returning({ id: challenges.id });
    if (!created) throw new Error("Insert of a challenge returned no row");
    return finish(created.id);
  }
  const before = await loadChallengeParts(id);
  if (!before) return { ok: false, error: "not_found" };
  await db.update(challenges).set(values).where(eq(challenges.id, id));
  // A changed entry name invalidates what verification and previews proved.
  for (const language of ["python", "javascript"] as const) {
    if (before.challenge.functionSignature[language] !== input.entry[language]) {
      await invalidateLanguage(id, language);
    }
  }
  return finish(id);
}

async function invalidateLanguage(challengeId: string, language: "python" | "javascript"): Promise<void> {
  await db
    .update(referenceSolutions)
    .set({ lastVerifiedAt: null, lastVerifiedPassed: null })
    .where(and(eq(referenceSolutions.challengeId, challengeId), eq(referenceSolutions.language, language)));
  await db
    .update(bugTemplates)
    .set({ lastPreviewFailed: null })
    .where(and(eq(bugTemplates.challengeId, challengeId), eq(bugTemplates.language, language)));
}

function canonicalTest(test: { name: string; visibility: string; weight: number; args: JsonValue; expected: JsonValue }): string {
  return JSON.stringify([test.name, test.visibility, test.weight, test.args, test.expected]);
}

function parsedRow(row: TestRowInput): { args: JsonValue[]; expected: JsonValue } {
  const args = parseJsonText(row.args);
  const expected = parseJsonText(row.expected);
  if (!args.ok || !Array.isArray(args.value) || !expected.ok) {
    throw new Error(`Test ${row.name} holds invalid JSON; validate before saving`);
  }
  return { args: args.value, expected: expected.value };
}

/** Replaces the tests of a challenge in place: rows keep their id, so run history stays attached. */
export async function saveTests(challengeId: string, rows: TestRowInput[]): Promise<SaveResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return { ok: false, error: "not_found" };

  const existing = new Map(parts.tests.map((test) => [test.id, test]));
  const incomingIds = new Set(rows.flatMap((row) => (row.rowId ? [row.rowId] : [])));
  const renames = new Map<string, string>();
  let changed = parts.tests.some((test) => !incomingIds.has(test.id));

  await db.transaction(async (tx) => {
    const removed = parts.tests.filter((test) => !incomingIds.has(test.id)).map((test) => test.id);
    if (removed.length > 0) await tx.delete(testCases).where(inArray(testCases.id, removed));

    for (const [index, row] of rows.entries()) {
      const { args, expected } = parsedRow(row);
      const current = row.rowId ? existing.get(row.rowId) : undefined;
      if (current) {
        const before = canonicalTest({
          name: current.name,
          visibility: current.visibility,
          weight: current.weight,
          args: (current.inputJson as { args: JsonValue }).args,
          expected: current.expectedJson,
        });
        const after = canonicalTest({ name: row.name, visibility: row.visibility, weight: row.weight, args, expected });
        if (before !== after) changed = true;
        if (current.name !== row.name) renames.set(current.name, row.name);
        await tx
          .update(testCases)
          .set({
            name: row.name,
            visibility: row.visibility,
            weight: row.weight,
            inputJson: { args },
            expectedJson: expected,
            orderIndex: index,
            updatedAt: new Date(),
          })
          .where(eq(testCases.id, current.id));
      } else {
        changed = true;
        await tx.insert(testCases).values({
          challengeId,
          name: row.name,
          visibility: row.visibility,
          weight: row.weight,
          inputJson: { args },
          expectedJson: expected,
          orderIndex: index,
        });
      }
    }

    // Keep template targets pointing at renamed tests.
    if (renames.size > 0) {
      for (const template of parts.templates) {
        const next = template.targetTestNames.map((name) => renames.get(name) ?? name);
        if (next.some((name, position) => name !== template.targetTestNames[position])) {
          await tx.update(bugTemplates).set({ targetTestNames: next }).where(eq(bugTemplates.id, template.id));
        }
      }
    }
    if (changed) {
      await tx.update(referenceSolutions).set({ lastVerifiedAt: null, lastVerifiedPassed: null }).where(eq(referenceSolutions.challengeId, challengeId));
      await tx.update(bugTemplates).set({ lastPreviewFailed: null }).where(eq(bugTemplates.challengeId, challengeId));
    }
    await tx.update(challenges).set({ updatedAt: new Date() }).where(eq(challenges.id, challengeId));
  });
  return finish(challengeId);
}

export async function saveReference(challengeId: string, input: ReferenceInput): Promise<SaveResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return { ok: false, error: "not_found" };
  const current = parts.references.find((reference) => reference.language === input.language);
  if (!current) {
    await db.insert(referenceSolutions).values({ challengeId, language: input.language, code: input.code });
    await invalidateLanguage(challengeId, input.language);
  } else if (current.code !== input.code) {
    await db
      .update(referenceSolutions)
      .set({ code: input.code, lastVerifiedAt: null, lastVerifiedPassed: null, updatedAt: new Date() })
      .where(eq(referenceSolutions.id, current.id));
    await db
      .update(bugTemplates)
      .set({ lastPreviewFailed: null })
      .where(and(eq(bugTemplates.challengeId, challengeId), eq(bugTemplates.language, input.language)));
  }
  await touch(challengeId);
  return finish(challengeId);
}

/** Replaces the bug templates of a challenge. A template whose transform changed loses its stored preview. */
export async function saveBugTemplates(challengeId: string, templates: BugTemplateInput[]): Promise<SaveResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return { ok: false, error: "not_found" };

  const testNames = new Set(parts.tests.map((test) => test.name));
  const fields: FieldErrors = {};
  templates.forEach((template, index) => {
    const unknown = template.targetTestNames.filter((name) => !testNames.has(name));
    if (unknown.length > 0) {
      fields[`templates.${index}.targetTestNames`] = `Unknown test ${unknown.length === 1 ? "name" : "names"}: ${unknown.join(", ")}`;
    }
  });
  if (Object.keys(fields).length > 0) return { ok: false, error: "invalid", fields };

  const existing = new Map(parts.templates.map((template) => [template.id, template]));
  const incomingIds = new Set(templates.flatMap((template) => (template.rowId ? [template.rowId] : [])));

  await db.transaction(async (tx) => {
    const removed = parts.templates.filter((template) => !incomingIds.has(template.id)).map((template) => template.id);
    if (removed.length > 0) await tx.delete(bugTemplates).where(inArray(bugTemplates.id, removed));
    for (const template of templates) {
      const current = template.rowId ? existing.get(template.rowId) : undefined;
      const values = {
        key: template.key,
        title: template.title,
        description: template.description,
        language: template.language,
        transform: template.transform,
        targetTestNames: template.targetTestNames,
        localizationKeywords: template.localizationKeywords,
      };
      if (current) {
        const sameBehavior =
          current.language === template.language &&
          JSON.stringify(current.transform) === JSON.stringify(template.transform);
        await tx
          .update(bugTemplates)
          .set({ ...values, lastPreviewFailed: sameBehavior ? current.lastPreviewFailed : null, updatedAt: new Date() })
          .where(eq(bugTemplates.id, current.id));
      } else {
        await tx.insert(bugTemplates).values({ challengeId, ...values });
      }
    }
    await tx.update(challenges).set({ updatedAt: new Date() }).where(eq(challenges.id, challengeId));
  });
  return finish(challengeId);
}

export async function saveRubric(
  challengeId: string,
  weights: typeof DEFAULT_RUBRIC,
): Promise<SaveResult> {
  const updated = await db
    .update(challenges)
    .set({ rubricWeights: weights, updatedAt: new Date() })
    .where(eq(challenges.id, challengeId))
    .returning({ id: challenges.id });
  if (updated.length === 0) return { ok: false, error: "not_found" };
  return finish(challengeId);
}

async function freeSlug(base: string): Promise<string> {
  const rows = await db
    .select({ slug: challenges.slug })
    .from(challenges)
    .where(like(challenges.slug, `${base}%`));
  const taken = new Set(rows.map((row) => row.slug));
  if (!taken.has(base)) return base;
  let counter = 2;
  while (taken.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

export type DuplicateResult = { ok: true; id: string; slug: string } | { ok: false; error: "not_found" };

/** Copies tests, references, and templates into an unpublished challenge with slug "<slug>-copy". */
export async function duplicateChallenge(challengeId: string): Promise<DuplicateResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return { ok: false, error: "not_found" };
  const slug = await freeSlug(slugify(`${parts.challenge.slug}-copy`));
  const id = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(challenges)
      .values({
        title: `${parts.challenge.title} (copy)`.slice(0, 80),
        slug,
        statementMd: parts.challenge.statementMd,
        difficulty: parts.challenge.difficulty,
        languages: parts.challenge.languages,
        timeLimitMin: parts.challenge.timeLimitMin,
        tokenBudget: parts.challenge.tokenBudget,
        rubricWeights: parts.challenge.rubricWeights,
        functionSignature: parts.challenge.functionSignature,
        isPublished: false,
      })
      .returning({ id: challenges.id });
    if (!created) throw new Error("Insert of a challenge returned no row");
    if (parts.tests.length > 0) {
      await tx.insert(testCases).values(
        parts.tests.map((test) => ({
          challengeId: created.id,
          name: test.name,
          inputJson: test.inputJson,
          expectedJson: test.expectedJson,
          visibility: test.visibility,
          weight: test.weight,
          orderIndex: test.orderIndex,
        })),
      );
    }
    if (parts.references.length > 0) {
      await tx.insert(referenceSolutions).values(
        parts.references.map((reference) => ({
          challengeId: created.id,
          language: reference.language,
          code: reference.code,
        })),
      );
    }
    if (parts.templates.length > 0) {
      await tx.insert(bugTemplates).values(
        parts.templates.map((template) => ({
          challengeId: created.id,
          key: template.key,
          title: template.title,
          description: template.description,
          language: template.language,
          transform: template.transform,
          targetTestNames: template.targetTestNames,
          localizationKeywords: template.localizationKeywords,
        })),
      );
    }
    return created.id;
  });
  return { ok: true, id, slug };
}

export type PublishResult =
  | { ok: true; isPublished: boolean; checklist: ChecklistResult }
  | { ok: false; error: "not_found" }
  | { ok: false; error: "checklist_failed"; checklist: ChecklistResult };

async function checklistNow(challengeId: string): Promise<ChecklistResult | null> {
  const parts = await loadChallengeParts(challengeId);
  return parts ? evaluatePublishChecklist(checklistInputFrom(parts)) : null;
}

/**
 * Publishing runs the checklist. A reference that was not verified lately, and
 * templates that were not previewed, are checked inline before the verdict.
 * A failing item refuses the publish and is returned for the UI to list.
 */
async function checklistWithInlineChecks(challengeId: string): Promise<ChecklistResult | null> {
  let checklist = await checklistNow(challengeId);
  if (!checklist) return null;
  if (!checklist.passed) {
    const parts = await loadChallengeParts(challengeId);
    const languages = parts?.challenge.languages ?? [];
    for (const item of checklist.failing) {
      if (item.stale && item.key.startsWith("reference_")) {
        const language = item.key === "reference_python" ? "python" : "javascript";
        if (languages.includes(language)) await verifyReference(challengeId, language);
      }
    }
    for (const language of ["python", "javascript"] as const) {
      if (languages.includes(language)) await previewMissingTemplates(challengeId, language);
    }
    checklist = (await checklistNow(challengeId)) ?? checklist;
  }
  return checklist;
}

export async function publishChallenge(challengeId: string): Promise<PublishResult> {
  const checklist = await checklistWithInlineChecks(challengeId);
  if (!checklist) return { ok: false, error: "not_found" };
  if (publishGate(false, checklist) !== "publishable") {
    return { ok: false, error: "checklist_failed", checklist };
  }
  await db.update(challenges).set({ isPublished: true, updatedAt: new Date() }).where(eq(challenges.id, challengeId));
  return { ok: true, isPublished: true, checklist };
}

/**
 * Runs after every admin save. A published challenge whose checklist is no
 * longer complete, after stale checks re-run inline, is unpublished.
 */
export async function enforcePublishGate(challengeId: string): Promise<{ unpublished: boolean }> {
  const [row] = await db
    .select({ isPublished: challenges.isPublished })
    .from(challenges)
    .where(eq(challenges.id, challengeId))
    .limit(1);
  if (!row?.isPublished) return { unpublished: false };
  const checklist = await checklistWithInlineChecks(challengeId);
  if (!checklist || publishGate(true, checklist) !== "unpublish") return { unpublished: false };
  await db.update(challenges).set({ isPublished: false, updatedAt: new Date() }).where(eq(challenges.id, challengeId));
  return { unpublished: true };
}

export async function unpublishChallenge(challengeId: string): Promise<PublishResult> {
  const updated = await db
    .update(challenges)
    .set({ isPublished: false, updatedAt: new Date() })
    .where(eq(challenges.id, challengeId))
    .returning({ id: challenges.id });
  if (updated.length === 0) return { ok: false, error: "not_found" };
  const checklist = await checklistNow(challengeId);
  if (!checklist) return { ok: false, error: "not_found" };
  return { ok: true, isPublished: false, checklist };
}
