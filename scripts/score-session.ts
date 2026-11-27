import { createScoringService, drizzleScoreStore } from "../lib/scoring/service";

// A separate process cannot share the web server's per-session run lock, and
// opening the run queue here would reconcile that server's runs. A closed
// session takes no runs, so scoring needs no lock.
const { scoreSession } = createScoringService(drizzleScoreStore, {
  lock: (_sessionId, fn) => fn(),
});

/**
 * Scores (or recomputes) one closed session from the command line:
 *   pnpm score:session <sessionId> [--force]
 * Prints the total and each component, then exits.
 */
async function main() {
  const [sessionId, ...flags] = process.argv.slice(2);
  if (!sessionId) {
    console.error("Usage: pnpm score:session <sessionId> [--force]");
    process.exit(2);
  }
  const record = await scoreSession(sessionId, { force: flags.includes("--force") });
  if (record.status !== "completed") {
    console.error(`Scoring ${record.status}: ${record.error ?? "no error recorded"}`);
    process.exit(1);
  }
  console.log(`Session ${sessionId}: ${record.total}/100 (grader ${record.graderMode}, version ${record.version})`);
  for (const component of record.breakdown.components) {
    console.log(`  ${component.key.padEnd(20)} ${String(component.score).padStart(2)}/${component.max}`);
    for (const criterion of component.criteria) {
      console.log(`    - ${criterion.label}: ${criterion.points}/${criterion.max}. ${criterion.evidence}`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });