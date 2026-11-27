import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db, sqlClient } from "../lib/db";
import { scorecards, sessions } from "../lib/db/schema";
import { traceSchema, type Trace } from "../lib/landing/traceSchema";
import { loadScoringInput } from "../lib/scoring/load";
import { COMPONENT_LABELS } from "../lib/scoring/types";

/**
 * Writes lib/landing/trace.json from the Priya Natarajan and Daniel Okafor
 * synthetic sessions:  pnpm landing:trace
 * Read-only. Reads prompts, runs, the baseline run's failing test names and the
 * stored scorecards; never the defect template.
 */
const PRIYA = "priya.natarajan@synthetic.verdict";
const DANIEL = "daniel.okafor@synthetic.verdict";
const ROW_LABELS = ["Specificity", "Examples and test references", "Conciseness"];
const EXCERPT_BEFORE = 5;
const EXCERPT_AFTER = 2;

async function sessionByEmail(email: string) {
  const [row] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.candidateEmail, email)).limit(1);
  if (!row) throw new Error(`No session for ${email}. Run pnpm seed:candidates first.`);
  const [card] = await db.select().from(scorecards).where(eq(scorecards.sessionId, row.id)).limit(1);
  if (!card || card.status !== "completed") throw new Error(`No completed scorecard for ${email}.`);
  const input = await loadScoringInput(row.id);
  if (!input) throw new Error(`Session ${row.id} could not be loaded.`);
  return { input, card };
}

function rowsOf(card: { breakdown: { components: Array<{ key: string; criteria: Array<{ label: string; points: number; max: number; evidence: string }> }> } }) {
  const quality = card.breakdown.components.find((component) => component.key === "prompt_quality");
  return ROW_LABELS.map((label) => {
    const found = quality?.criteria.find((criterion) => criterion.label === label);
    if (!found) throw new Error(`Criterion ${label} missing from prompt_quality.`);
    return { label: found.label, points: found.points, max: found.max, evidence: found.evidence };
  });
}

/** First differing region between two codes, as two display lines and the index of the changed line. */
function twoLineDiff(before: string, after: string) {
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const removed = a.slice(start, a.length - end);
  const added = b.slice(start, b.length - end);
  const lines: Trace["priya"]["diff"]["lines"] =
    removed.length > 0 && added.length > 0
      ? [{ kind: "remove", text: removed[0] ?? "" }, { kind: "add", text: added[0] ?? "" }]
      : removed.length > 0
        ? [{ kind: "remove", text: removed[0] ?? "" }, { kind: "context", text: a[a.length - end] ?? a[start + 1] ?? "" }]
        : [{ kind: "context", text: a[start - 1] ?? "" }, { kind: "add", text: added[0] ?? "" }];
  return { lines, start };
}

async function main() {
  const priya = await sessionByEmail(PRIYA);
  const daniel = await sessionByEmail(DANIEL);
  const { input } = priya;

  const first = input.runs[0];
  const baseline = input.runs.find((run) => run.isInjectionBaseline);
  const last = [...input.runs].reverse().find((run) => !run.isInjectionBaseline && run.phase === "debugging");
  const pre = input.session.preInjectionCode;
  if (!first || !baseline || !last || !pre) throw new Error("Priya's session lacks a first run, baseline run, debug run or pre-injection code.");
  if (input.turns.length !== 2) throw new Error(`Expected 2 prompts for Priya, found ${input.turns.length}.`);

  const { lines, start } = twoLineDiff(pre, baseline.code);
  const from = Math.max(0, start - EXCERPT_BEFORE);
  const count = start - from + 1 + EXCERPT_AFTER;
  const window = (code: string) => code.split("\n").slice(from, from + count);

  const debugComponent = priya.card.breakdown.components.find((component) => component.key === "debug_test_cases");
  const evidenceCriterion = debugComponent?.criteria.find((criterion) => criterion.label === "Regression fixed");
  if (!evidenceCriterion) throw new Error("Priya's scorecard has no Regression fixed criterion.");

  const danielFirst = daniel.input.turns[0];
  if (!danielFirst) throw new Error("Daniel has no prompts.");

  const trace: Trace = traceSchema.parse({
    challenge: { title: input.challenge.title, slug: input.challenge.slug, language: input.session.language },
    priya: {
      name: input.session.candidateName,
      prompts: input.turns.map((turn) => ({ text: turn.prompt, promptTokens: turn.promptTokens, completionTokens: turn.completionTokens })),
      tests: input.testCases.map((test) => ({ name: test.name, visibility: test.visibility })),
      baselineFailing: baseline.results.filter((result) => !result.passed).map((result) => result.name),
      tokenBudget: input.session.tokenBudget,
      tokensPerTurn: input.turns.map((turn) => turn.promptTokens + turn.completionTokens),
      total: priya.card.total,
      components: priya.card.breakdown.components.map((component) => ({
        key: component.key,
        label: COMPONENT_LABELS[component.key],
        score: component.score,
        max: component.max,
      })),
      evidence: { componentKey: "debug_test_cases", label: evidenceCriterion.label, evidence: evidenceCriterion.evidence },
      code: { generated: window(first.code), fixed: window(last.code) },
      diff: { lines, defectLine: start - from },
      rows: rowsOf(priya.card),
    },
    daniel: {
      name: daniel.input.session.candidateName,
      total: daniel.card.total,
      firstPrompt: danielFirst.prompt,
      rows: rowsOf(daniel.card),
    },
  });

  fs.writeFileSync(path.join("lib", "landing", "trace.json"), `${JSON.stringify(trace, null, 2)}\n`);
  console.log(`lib/landing/trace.json  ${trace.priya.name} ${trace.priya.total}, ${trace.daniel.name} ${trace.daniel.total}, baseline failing: ${trace.priya.baselineFailing.join(", ")}`);
}

main()
  .then(async () => {
    await sqlClient.end();
    process.exit(0);
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
