import { spawnSync } from "node:child_process";
import { SYNTHETIC_PERSONAS } from "../lib/synthetic/personas";
import { seedSyntheticCandidates, type SyntheticRow } from "../lib/synthetic/run";

/**
 * Recreates the five synthetic candidates by driving the real engine:
 *   pnpm seed:candidates [--only priya,marcus]
 * Idempotent. Uses the offline mock model whatever AI_PROVIDER says.
 */
function printTable(rows: SyntheticRow[]) {
  const header = [
    "Name",
    "Challenge",
    "Lang",
    "Phase",
    "Total",
    "Target",
    "PQ/PI/TC/DTC",
    "Tokens",
    "Savings",
    "Fixed",
  ];
  const body = rows.map((row) => [
    row.name,
    row.challenge,
    row.language,
    row.phase,
    String(row.total),
    `~${row.targetTotal}`,
    `${row.promptQuality}/${row.promptImprovement}/${row.testCases}/${row.debugTestCases}`,
    row.tokensUsed.toLocaleString("en-US"),
    `${row.savingsPct}%`,
    row.defectFixed,
  ]);
  const widths = header.map((title, column) =>
    Math.max(title.length, ...body.map((line) => (line[column] ?? "").length)),
  );
  const format = (line: string[]) =>
    line.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ");
  console.log(format(header));
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  for (const line of body) console.log(format(line));
}

async function main() {
  const onlyAt = process.argv.indexOf("--only");
  const only = onlyAt >= 0 ? process.argv[onlyAt + 1]?.split(",") : undefined;

  const priya = SYNTHETIC_PERSONAS.find((persona) => persona.key === "priya");
  if (priya && (!only || only.includes("priya"))) {
    console.log(`Priya's first prompt, scored by pnpm score:prompt:\n`);
    spawnSync(
      process.execPath,
      [
        "--env-file=.env",
        "--import",
        "tsx",
        "scripts/score-prompt.ts",
        priya.challengeSlug,
        priya.language,
        priya.firstPrompt,
      ],
      { stdio: "inherit" },
    );
    console.log("");
  }

  const rows = await seedSyntheticCandidates((line) => console.log(line), only);
  console.log("");
  printTable(rows);
  console.log(`\n${rows.length} synthetic session${rows.length === 1 ? "" : "s"} scored.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
