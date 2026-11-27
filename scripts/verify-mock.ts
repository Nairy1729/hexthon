import { asc, eq } from "drizzle-orm";
import { buildMockResponseText, classifyPrompt, chooseMockCode } from "../lib/ai/mock";
import { extractCode } from "../lib/ai/extract";
import { loadMockFixture } from "../lib/ai/fixture";
import { db } from "../lib/db";
import { challenges, testCases, type JsonValue } from "../lib/db/schema";
import { seedChallenges } from "../lib/db/seed/index";
import { getExecutor } from "../lib/execution";
import { runTests } from "../lib/execution/runner";

const SPECIFIC =
  "Write the function. Handle the empty input and the edge cases, sort by order first, round to one decimal, and see the example tests in the tests tab.";

function args(input: JsonValue): JsonValue[] {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Array.isArray(input.args) ? input.args : [];
}

async function main() {
  const rows = await db.select().from(challenges).orderBy(asc(challenges.slug));
  console.log("prompt kinds:", classifyPrompt(SPECIFIC), classifyPrompt("Write the solution"));
  for (const challenge of rows) {
    const tests = await db.select().from(testCases).where(eq(testCases.challengeId, challenge.id)).orderBy(asc(testCases.orderIndex));
    for (const language of ["python", "javascript"] as const) {
      const seed = seedChallenges.find((c) => c.slug === challenge.slug)?.referenceSolutions.find((r) => r.language === language)?.code ?? "";
      const fixture = await loadMockFixture(challenge.id, language);
      if (!fixture) throw new Error("no fixture");
      for (const [kind, prompt] of [["specific", SPECIFIC], ["fix", "the tests are failing, fix the bug"], ["vague", "Write the solution"]] as const) {
        const response = buildMockResponseText(prompt, fixture);
        const code = extractCode(response, language) ?? "";
        const run = await runTests({
          language,
          code,
          entryName: challenge.functionSignature[language],
          testCases: tests.map((t) => ({ id: t.id, name: t.name, visibility: t.visibility, weight: t.weight, args: args(t.inputJson), expected: t.expectedJson })),
          executor: getExecutor(),
        });
        console.log(
          `${challenge.slug.padEnd(24)} ${language.padEnd(10)} ${kind.padEnd(9)} choice=${chooseMockCode(prompt, fixture).kind.padEnd(8)} equalsSeed=${code === seed.trim()} dbEqualsSeed=${fixture.cleanCode === seed} run=${run.passedCount}/${run.totalCount}`,
        );
      }
    }
  }
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
