import { and, eq } from "drizzle-orm";
import { applyTransform } from "../lib/bugs/transform";
import { db } from "../lib/db";
import { bugTemplates, challenges, testCases } from "../lib/db/schema";
import { buildSinglePromptInput, scoreSinglePrompt } from "../lib/scoring/singlePrompt";
import { getMockSource } from "../lib/session/queries";

/**
 * Prints the Prompt Quality heuristic points for one prompt, with the
 * detection evidence. Reads the challenge, writes nothing:
 *   pnpm score:prompt <challengeSlug> <language> "<prompt text>" [--phase debugging]
 * While debugging, the "current snapshot" is the reference solution with its
 * first bug template applied, and every public test counts as failing.
 */
async function main() {
  const positional = process.argv.slice(2);
  let phaseValue: string | undefined = "generating";
  const phaseAt = positional.indexOf("--phase");
  if (phaseAt >= 0) {
    phaseValue = positional[phaseAt + 1];
    positional.splice(phaseAt, 2);
  }
  const [slug, language, prompt] = positional;
  if (
    !slug ||
    (language !== "python" && language !== "javascript") ||
    !prompt ||
    (phaseValue !== "generating" && phaseValue !== "debugging")
  ) {
    console.error(
      'Usage: pnpm score:prompt <challengeSlug> <python|javascript> "<prompt text>" [--phase debugging]',
    );
    process.exit(2);
  }

  const [challenge] = await db.select().from(challenges).where(eq(challenges.slug, slug)).limit(1);
  if (!challenge) {
    console.error(`No challenge with slug "${slug}".`);
    process.exit(1);
  }
  const tests = await db.select().from(testCases).where(eq(testCases.challengeId, challenge.id));

  let snapshotCode: string | undefined;
  let templateKey: string | undefined;
  let template: Parameters<typeof buildSinglePromptInput>[0]["template"] = null;
  if (phaseValue === "debugging") {
    const source = await getMockSource(challenge.id, language);
    snapshotCode = source.referenceCode ?? undefined;
    const bug = source.bugTemplates[0];
    if (snapshotCode && bug) {
      const mutated = applyTransform(snapshotCode, bug.transform);
      if (mutated.applied) snapshotCode = mutated.code;
      templateKey = bug.key;
      const [row] = await db
        .select()
        .from(bugTemplates)
        .where(
          and(
            eq(bugTemplates.challengeId, challenge.id),
            eq(bugTemplates.language, language),
            eq(bugTemplates.key, bug.key),
          ),
        )
        .limit(1);
      if (row) {
        template = {
          key: row.key,
          title: row.title,
          description: row.description,
          localizationKeywords: row.localizationKeywords,
        };
      }
    }
  }
  const input = buildSinglePromptInput({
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
    testCases: tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      orderIndex: test.orderIndex,
    })),
    language,
    prompt,
    phase: phaseValue,
    snapshotCode,
    template,
  });

  const { evaluation, evidence } = scoreSinglePrompt(input);
  console.log(`${challenge.slug} / ${language} / ${phaseValue}${templateKey ? ` (snapshot: ${templateKey})` : ""}`);
  console.log(`Prompt: ${evaluation.tokens} tokens`);
  for (const key of ["specificity", "constraints", "examples", "conciseness"] as const) {
    console.log(`  ${key.padEnd(12)} ${evaluation[key]}/5`);
    console.log(`    ${evidence[key]}`);
  }
  const d = evaluation.detail;
  console.log("Detection:");
  console.log(
    `  namedFunction=${d.namedFunction} language/type=${d.namedLanguageOrType} statedOutput=${d.statedOutput}`,
  );
  console.log(
    `  edgeTerms=[${d.edgeTerms.join(", ")}] namedPublicTest=${d.namedPublicTest} example=${d.hasExample}`,
  );
  console.log(
    `  statementOverlap=${Math.round(d.statementOverlap * 100)}% pastedStatement=${d.pastedStatement}`,
  );
  if (d.debugging) {
    console.log(
      `  debugging: failingTest=${d.namedFailingTest} quotedCode=${d.quotedCode} suspectedArea=${d.namedArea}`,
    );
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
