import { count, sql } from "drizzle-orm";
import { z } from "zod";
import { checklistCount, evaluatePublishChecklist } from "@/lib/admin/publishChecklist";
import { checklistInputFrom, loadChallengeParts } from "@/lib/admin/queries";
import { previewMissingTemplates, verifyReference } from "@/lib/admin/verify";
import { db, sqlClient } from "./index";
import { assertSeedInvariants, seedChallenges } from "./seed/index";
import {
  bugTemplates,
  challenges,
  referenceSolutions,
  testCases,
} from "./schema";

const transformSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("regex_replace"),
    pattern: z.string().min(1),
    flags: z.string(),
    replacement: z.string(),
    occurrence: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("line_delete"),
    pattern: z.string().min(1),
    occurrence: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("constant_shift"),
    pattern: z.string().min(1),
    delta: z.number(),
    occurrence: z.number().int().positive(),
  }),
]);

const seedPayloadSchema = z.array(
  z.object({
    title: z.string().min(1),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    statementMd: z.string().min(1),
    difficulty: z.enum(["easy", "medium", "hard"]),
    languages: z.array(z.enum(["python", "javascript"])).length(2),
    timeLimitMin: z.number().int().positive(),
    tokenBudget: z.number().int().positive(),
    functionSignature: z.object({
      python: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      javascript: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
    }),
    isPublished: z.literal(true),
    testCases: z
      .array(
        z.object({
          name: z.string().regex(/^[a-z0-9_]+$/),
          inputJson: z.object({ args: z.array(z.json()) }),
          expectedJson: z.json(),
          visibility: z.enum(["public", "hidden"]),
          weight: z.number().int().positive(),
          orderIndex: z.number().int().min(0).max(7),
        }),
      )
      .length(8),
    referenceSolutions: z
      .array(
        z.object({
          language: z.enum(["python", "javascript"]),
          code: z.string().min(1),
        }),
      )
      .length(2),
    bugTemplates: z.array(
      z.object({
        key: z.string().min(1),
        title: z.string().min(1),
        description: z.string().min(1),
        language: z.enum(["python", "javascript"]),
        transform: transformSchema,
        targetTestNames: z.array(z.string()),
        localizationKeywords: z.array(z.string().min(1)).min(2).max(4),
      }),
    ),
  }),
);

const rubricWeights = {
  promptQuality: 40,
  promptImprovement: 10,
  testCases: 30,
  debugTestCases: 20,
};

async function main() {
  assertSeedInvariants(seedChallenges);
  seedPayloadSchema.parse(seedChallenges);

  await db.transaction(async (tx) => {
    await tx.execute(sql`
      TRUNCATE TABLE
        scorecards,
        integrity_events,
        token_ledger,
        execution_runs,
        prompt_turns,
        sessions,
        bug_templates,
        reference_solutions,
        test_cases,
        challenges
      RESTART IDENTITY CASCADE
    `);

    for (const challenge of seedChallenges) {
      const [inserted] = await tx
        .insert(challenges)
        .values({
          title: challenge.title,
          slug: challenge.slug,
          statementMd: challenge.statementMd,
          difficulty: challenge.difficulty,
          languages: [...challenge.languages],
          timeLimitMin: challenge.timeLimitMin,
          tokenBudget: challenge.tokenBudget,
          rubricWeights,
          functionSignature: challenge.functionSignature,
          isPublished: challenge.isPublished,
        })
        .returning({ id: challenges.id });
      if (!inserted) {
        throw new Error(`Failed to insert challenge ${challenge.slug}`);
      }

      await tx.insert(testCases).values(
        challenge.testCases.map((testCase) => ({
          challengeId: inserted.id,
          name: testCase.name,
          inputJson: testCase.inputJson,
          expectedJson: testCase.expectedJson,
          visibility: testCase.visibility,
          weight: testCase.weight,
          orderIndex: testCase.orderIndex,
        })),
      );
      await tx.insert(referenceSolutions).values(
        challenge.referenceSolutions.map((solution) => ({
          challengeId: inserted.id,
          language: solution.language,
          code: solution.code,
        })),
      );
      // Distinct createdAt values keep seed order recoverable: the MOCK_AI
      // provider applies the first non-generic template in this order.
      const templateBase = Date.now();
      await tx.insert(bugTemplates).values(
        challenge.bugTemplates.map((template, index) => ({
          createdAt: new Date(templateBase + index),
          challengeId: inserted.id,
          key: template.key,
          title: template.title,
          description: template.description,
          language: template.language,
          transform: template.transform,
          targetTestNames: [...template.targetTestNames],
          localizationKeywords: [...template.localizationKeywords],
        })),
      );
    }
  });

  const [challengeCount] = await db
    .select({ value: count() })
    .from(challenges);
  const [testCaseCount] = await db.select({ value: count() }).from(testCases);
  const [solutionCount] = await db
    .select({ value: count() })
    .from(referenceSolutions);
  const [bugCount] = await db.select({ value: count() }).from(bugTemplates);
  const counts = {
    challenges: challengeCount?.value ?? 0,
    test_cases: testCaseCount?.value ?? 0,
    reference_solutions: solutionCount?.value ?? 0,
    bug_templates: bugCount?.value ?? 0,
  };
  console.log(`challenges: ${counts.challenges}`);
  console.log(`test_cases: ${counts.test_cases}`);
  console.log(`reference_solutions: ${counts.reference_solutions}`);
  console.log(`bug_templates: ${counts.bug_templates}`);
  if (
    counts.challenges !== 3 ||
    counts.test_cases !== 24 ||
    counts.reference_solutions !== 6 ||
    counts.bug_templates !== 18
  ) {
    throw new Error(
      "Expected 3 challenges, 24 test cases, 6 reference solutions, and 18 bug templates",
    );
  }

  // Published challenges must stand at a full publish checklist: verify every
  // reference and preview every template now, as the admin editor would.
  const seeded = await db.select({ id: challenges.id, slug: challenges.slug }).from(challenges);
  for (const challenge of seeded) {
    for (const language of ["python", "javascript"] as const) {
      const verified = await verifyReference(challenge.id, language);
      if (!verified.ok) throw new Error(`${challenge.slug} ${language} reference did not verify`);
      await previewMissingTemplates(challenge.id, language);
    }
    const parts = await loadChallengeParts(challenge.id);
    if (!parts) throw new Error(`${challenge.slug} vanished after seeding`);
    const checklist = evaluatePublishChecklist(checklistInputFrom(parts));
    const { passed, total } = checklistCount(checklist);
    console.log(`checklist ${challenge.slug}: ${passed}/${total}`);
    if (!checklist.passed) {
      throw new Error(`${challenge.slug} is published at ${passed}/${total}: ${checklist.failing.map((item) => item.detail).join("; ")}`);
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sqlClient.end();
  });
