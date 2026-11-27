import { and, eq } from "drizzle-orm";
import { extractCode } from "../lib/ai/extract";
import { db } from "../lib/db";
import { challenges, integrityEvents, sessions, tokenLedger } from "../lib/db/schema";
import { createSession } from "../lib/session/create";
import { recordBudgetWarning, recordHintAccepted } from "../lib/session/mutations";
import { sessionTokenStats } from "../lib/tokens/context/load";
import { analyzePrompt } from "../lib/tokens/hints";
import { pendingWarnings } from "../lib/tokens/ledger";

/**
 * Manual check of the token engine against a running dev server with MOCK_AI=true:
 *   pnpm dev            (in another terminal)
 *   pnpm verify:tokens  [base URL, default http://localhost:3000]
 * It drives the real /generate route, so every number comes from the ledger.
 */
const BASE = process.argv[2] ?? "http://localhost:3000";

const PROMPTS = [
  "Write an LRU cache class with get and put. Handle the empty cache edge case and evict the least recently used entry when full.",
  "The get method must move the touched key to the most recent position. Show the example from the tests tab and keep put O(1).",
  "Handle updating an existing key in put: it should refresh recency without evicting anything, and capacity 1 must still evict correctly.",
  "Add a size method and make sure capacity 0 returns None for every get and never stores anything. Keep the rest of the class unchanged.",
  "Now double check the eviction order when get is called between two puts at capacity 2, and keep the explanation under two sentences.",
];

async function generate(
  sessionId: string,
  persona: string,
  body: Record<string, unknown>,
): Promise<{ status: number; text: string }> {
  const response = await fetch(`${BASE}/api/sessions/${sessionId}/generate`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `verdict_persona=${persona}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

async function newSession(slug: string, tokenBudget?: number): Promise<string> {
  const [challenge] = await db.select().from(challenges).where(eq(challenges.slug, slug)).limit(1);
  if (!challenge) throw new Error(`No challenge ${slug}. Run pnpm db:seed.`);
  const created = await createSession({
    challengeId: challenge.id,
    candidateName: "Token Check",
    candidateEmail: "token-check@synthetic.verdict",
    language: "python",
  });
  if (!created.ok) throw new Error(created.error);
  if (tokenBudget !== undefined) {
    await db.update(sessions).set({ tokenBudget }).where(eq(sessions.id, created.sessionId));
  }
  // Tagged so pnpm seed:candidates removes it and the dashboard can tell it apart.
  await db.update(sessions).set({ isSynthetic: true }).where(eq(sessions.id, created.sessionId));
  return created.sessionId;
}

function row(cells: (string | number)[], widths: number[]): string {
  return cells.map((cell, index) => String(cell).padEnd(widths[index] ?? 0)).join("  ");
}

async function printLedger(sessionId: string, title: string) {
  const stats = await sessionTokenStats(sessionId);
  if (!stats) throw new Error("no stats");
  const widths = [5, 7, 7, 7, 7, 40];
  console.log(`\n${title}`);
  console.log(row(["turn", "raw", "sent", "cached", "saved", "techniques"], widths));
  for (const turn of stats.perTurn) {
    console.log(
      row(
        [turn.turnIndex + 1, turn.raw, turn.sent, turn.cached, turn.saved, turn.techniques.join(",") || "-"],
        widths,
      ),
    );
  }
  console.log(
    `used ${stats.used}/${stats.budget} · savedGross ${stats.savedGross} · overhead ${stats.optimizerOverhead} · savedNet ${stats.savedNet} (${stats.savingsPct.toFixed(1)}%) · cost $${stats.costUsd.toFixed(4)}`,
  );
  return stats;
}

async function runTurns(sessionId: string, persona: string, extra: Record<string, unknown>, count: number) {
  let code = "";
  for (let index = 0; index < count; index += 1) {
    // A small edit before turn 3 so diff_context has something to send.
    if (index === 2 && code) code = `${code}\n# reviewed by hand\n`;
    const result = await generate(sessionId, persona, { prompt: PROMPTS[index], code, ...extra });
    if (result.status !== 200) throw new Error(`turn ${index + 1}: ${result.status} ${result.text}`);
    code = extractCode(result.text, "python") ?? code;
  }
}

async function main() {
  // 1. Five turns with every technique on (admin, environment defaults).
  const lru = await newSession("lru-cache");
  await runTurns(lru, "admin", {}, 5);
  const on = await printLedger(lru, "Five LRU turns, all techniques on");
  const [stored] = await db.select({ summary: sessions.contextSummary }).from(sessions).where(eq(sessions.id, lru));
  console.log(`contextSummary stored: ${stored?.summary ? `yes, up to turn ${stored.summary.upToTurnIndex + 1}` : "no"}`);
  if (on.perTurn[0]?.saved !== 0) console.log("FAIL: turn 1 should save 0");
  if (!on.perTurn.slice(1).every((turn) => turn.saved > 0)) console.log("FAIL: turns 2 and up should save tokens");
  // The summary starts once more than 3 turns precede the prompt: the fifth prompt (index 4).
  if (!on.perTurn[4]?.techniques.includes("rolling_summary")) console.log("FAIL: rolling_summary expected on the fifth prompt");
  const diffTurn = on.perTurn.find((turn) => turn.techniques.includes("diff_context"));
  console.log(`diff_context applied on turn ${diffTurn ? diffTurn.turnIndex + 1 : "never"}`);

  // 2. Admin switches every technique off: sent must equal raw.
  const off = await newSession("lru-cache");
  const allOff = { stable_prefix: false, code_elision: false, rolling_summary: false, diff_context: false };
  await runTurns(off, "admin", { techniqueFlags: allOff }, 3);
  const offStats = await printLedger(off, "Three turns, all techniques off (admin)");
  console.log(
    offStats.perTurn.every((turn) => turn.sent === turn.raw && turn.saved === 0)
      ? "OK: sent equals raw on every turn"
      : "FAIL: sent differs from raw with every technique off",
  );

  // 3. A candidate cannot turn techniques off.
  const cand = await newSession("lru-cache");
  await runTurns(cand, "candidate", { techniqueFlags: allOff }, 2);
  const candStats = await printLedger(cand, "Two turns, candidate sends all-off flags");
  console.log(
    (candStats.perTurn[1]?.saved ?? 0) > 0
      ? "OK: the server ignored the candidate's flags"
      : "FAIL: a candidate's flags were honored",
  );

  // 4. Budget warnings at 50, 75 and 90 percent, exactly once each.
  const small = await newSession("lru-cache", 3000);
  let code = "";
  for (const prompt of PROMPTS) {
    const result = await generate(small, "candidate", { prompt, code });
    if (result.status === 409) break;
    if (result.status !== 200) throw new Error(`${result.status} ${result.text}`);
    code = extractCode(result.text, "python") ?? code;
    const stats = await sessionTokenStats(small);
    if (!stats) break;
    // Two passes: the second must be a no-op (recorded: false).
    for (const threshold of pendingWarnings(stats.pct, stats.warningsSent)) {
      await recordBudgetWarning(small, threshold);
      await recordBudgetWarning(small, threshold);
    }
  }
  const events = await db
    .select({ metadata: integrityEvents.metadata })
    .from(integrityEvents)
    .where(and(eq(integrityEvents.sessionId, small), eq(integrityEvents.type, "budget_warning")));
  const [final] = await db.select({ used: sessions.tokensUsed, sent: sessions.budgetWarningsSent }).from(sessions).where(eq(sessions.id, small));
  console.log(
    `\nBudget 3,000: used ${final?.used}, budgetWarningsSent=[${final?.sent.join(",")}], budget_warning events=${events.length}`,
  );
  const thresholds = events.map((event) => (event.metadata as { threshold: number }).threshold).sort();
  console.log(new Set(thresholds).size === thresholds.length ? "OK: each threshold logged once" : "FAIL: duplicate threshold events");

  // 5. Hints: statement paste and editor paste, then Trim logs hint_accepted.
  const [challenge] = await db.select().from(challenges).where(eq(challenges.slug, "lru-cache")).limit(1);
  const statement = challenge?.statementMd ?? "";
  const pasted = `${statement}\nPlease implement it.`;
  const hintsA = analyzePrompt({
    prompt: pasted,
    statementMd: statement,
    currentCode: "",
    priorPrompts: [],
    phase: "generating",
    lastRunSummary: null,
  });
  console.log(`\nStatement paste hints: ${hintsA.map((hint) => hint.code).join(", ") || "none"}`);
  const trim = hintsA.find((hint) => hint.code === "statement_repeat");
  if (trim?.fix) {
    const result = await recordHintAccepted(lru, trim.code, trim.fix.removedTokens);
    const logged = await db
      .select({ id: integrityEvents.id })
      .from(integrityEvents)
      .where(and(eq(integrityEvents.sessionId, lru), eq(integrityEvents.type, "hint_accepted")));
    console.log(`Trim removes ~${trim.fix.removedTokens} tokens; hint_accepted events: ${logged.length} (${result.ok ? "ok" : "failed"})`);
  } else {
    console.log("FAIL: statement_repeat with a fix expected");
  }
  const editorCode = "class LRU:\n  def a(self):\n    pass\n  def b(self):\n    pass\n  def c(self):\n    pass\n  def d(self):\n    pass\n";
  const hintsB = analyzePrompt({
    prompt: `Here is my code, please review:\n${editorCode}`,
    statementMd: statement,
    currentCode: editorCode,
    priorPrompts: [],
    phase: "generating",
    lastRunSummary: null,
  });
  console.log(`Editor paste hints: ${hintsB.map((hint) => hint.code).join(", ") || "none"}`);

  const [ledgerCount] = await db.select({ id: tokenLedger.id }).from(tokenLedger).where(eq(tokenLedger.sessionId, lru)).limit(1);
  console.log(`\nSessions: lru=${lru} off=${off} candidate=${cand} small=${small} (ledger rows present: ${Boolean(ledgerCount)})`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
