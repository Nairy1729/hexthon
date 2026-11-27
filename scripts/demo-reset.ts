import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { asc } from "drizzle-orm";
import { db, sqlClient } from "../lib/db";
import { sessions } from "../lib/db/schema";

/**
 * Puts the database back to the demo state in under a minute:
 *   pnpm demo:reset [--force]
 * Truncates sessions and everything that hangs off them (turns, runs, ledger
 * rows, integrity events, scorecards), re-runs the idempotent seed, and
 * recreates the five synthetic candidates through the real engine. Refuses to
 * run with NODE_ENV=production unless --force is given.
 */
const BASE_URL = (process.env.DEMO_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

function step(label: string, script: string): void {
  const started = Date.now();
  console.log(`\n> ${label}`);
  const result = spawnSync(process.execPath, ["--env-file=.env", "--import", "tsx", script], {
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    console.error(`demo:reset  failed at "${label}" (exit ${result.status ?? "none"}).`);
    process.exit(result.status ?? 1);
  }
  console.log(`  ${label}: ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

async function main() {
  const started = Date.now();
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
    console.error("demo:reset  refused: NODE_ENV is production and this deletes every session. Re-run with --force to proceed.");
    process.exit(2);
  }

  console.log("> truncating sessions and dependents");
  await sqlClient.unsafe(
    "TRUNCATE TABLE sessions, prompt_turns, execution_runs, token_ledger, integrity_events, scorecards RESTART IDENTITY",
  );

  step("seed challenges", "lib/db/seed.ts");
  step("seed synthetic candidates", "scripts/seed-candidates.ts");
  if (existsSync("scripts/landing-trace.ts")) {
    step("landing trace", "scripts/landing-trace.ts");
  } else {
    console.log("\n> landing trace skipped: scripts/landing-trace.ts does not exist yet; run pnpm landing:trace once it does");
  }

  const rows = await db
    .select({ id: sessions.id, name: sessions.candidateName, phase: sessions.phase })
    .from(sessions)
    .orderBy(asc(sessions.candidateName));
  const priya = rows.find((row) => row.name.toLowerCase().startsWith("priya")) ?? rows[0];
  const other = rows.find((row) => row.name.toLowerCase().startsWith("marcus")) ?? rows.find((row) => row.id !== priya?.id);

  console.log(`\nSynthetic sessions: ${rows.length}`);
  for (const row of rows) console.log(`  ${row.id}  ${row.name.padEnd(18)} ${row.phase}`);

  console.log("\nDemo URLs");
  console.log(`  1. Candidate start   ${BASE_URL}/candidate`);
  if (priya) console.log(`  2. Priya scorecard   ${BASE_URL}/evaluator/sessions/${priya.id}`);
  if (priya && other) console.log(`  3. Compare           ${BASE_URL}/evaluator/compare?ids=${priya.id},${other.id}`);

  console.log(`\ndemo:reset  done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  await sqlClient.end({ timeout: 5 });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
