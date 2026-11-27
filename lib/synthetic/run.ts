import { and, eq, like, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { challenges, integrityEvents, sessions } from "@/lib/db/schema";
import { scoreSession } from "@/lib/scoring/service";
import { createSession } from "@/lib/session/create";
import { Driver } from "./driver";
import { SHOTS_PERSONA, SYNTHETIC_PERSONAS, type SyntheticPersona } from "./personas";
import { retimeSession } from "./retime";

export const SYNTHETIC_EMAIL_SUFFIX = "@synthetic.verdict";

export type SyntheticRow = {
  key: string;
  sessionId: string;
  name: string;
  challenge: string;
  language: string;
  phase: string;
  total: number;
  targetTotal: number;
  promptQuality: number;
  promptImprovement: number;
  testCases: number;
  debugTestCases: number;
  tokensUsed: number;
  savingsPct: number;
  /** "yes", "no", or "n/a" when no defect was injected. */
  defectFixed: string;
};

/** The seed must never reach a real provider: it forces the offline mock. */
export function forceMockProvider(): () => void {
  const before = { mock: process.env.MOCK_AI, provider: process.env.AI_PROVIDER };
  process.env.MOCK_AI = "true";
  process.env.AI_PROVIDER = "mock";
  return () => {
    if (before.mock === undefined) delete process.env.MOCK_AI;
    else process.env.MOCK_AI = before.mock;
    if (before.provider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = before.provider;
  };
}

/** Deletes every synthetic session. Turns, runs, ledger rows, events and scorecards cascade. */
export async function deleteSyntheticSessions(): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(
      or(
        eq(sessions.isSynthetic, true),
        like(sessions.candidateEmail, `%${SYNTHETIC_EMAIL_SUFFIX}`),
      ),
    )
    .returning({ id: sessions.id });
  return removed.length;
}

async function openSession(persona: SyntheticPersona): Promise<{
  driver: Driver;
  challenge: typeof challenges.$inferSelect;
}> {
  const [challenge] = await db
    .select()
    .from(challenges)
    .where(eq(challenges.slug, persona.challengeSlug))
    .limit(1);
  if (!challenge) throw new Error(`Challenge "${persona.challengeSlug}" is not seeded.`);

  const created = await createSession({
    challengeId: challenge.id,
    candidateName: persona.name,
    candidateEmail: persona.email,
    language: persona.language,
  });
  if (!created.ok) throw new Error(`${persona.name}: ${created.error}`);
  const sessionId = created.sessionId;
  await db
    .update(sessions)
    .set({
      isSynthetic: true,
      seed: persona.seed,
      ...(persona.tokenBudget ? { tokenBudget: persona.tokenBudget } : {}),
    })
    .where(eq(sessions.id, sessionId));

  const driver = new Driver(
    sessionId,
    persona.language,
    challenge.functionSignature[persona.language],
  );
  return { driver, challenge };
}

/**
 * An open session in the debugging phase, for the screenshot script: a
 * passing generation, an injected defect, and one unlocalized debug prompt.
 * It is a synthetic session; delete it with `deleteSyntheticSessions`.
 */
export async function createDebuggingSession(): Promise<string> {
  const restore = forceMockProvider();
  try {
    const { driver } = await openSession(SHOTS_PERSONA);
    await SHOTS_PERSONA.play(driver);
    return driver.sessionId;
  } finally {
    restore();
  }
}

async function playPersona(
  persona: SyntheticPersona,
  log: (line: string) => void,
): Promise<SyntheticRow> {
  const { driver, challenge } = await openSession(persona);
  const sessionId = driver.sessionId;  log(`  ${persona.name}: driving ${challenge.slug} (${persona.language})`);
  try {
    await persona.play(driver);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${persona.name}: ${message}`);
  }

  // Move the sitting into the past and stretch it to a believable length.
  const newStart = new Date(Date.now() - persona.startedAgoMin * 60_000);
  await retimeSession({
    sessionId,
    newStart,
    targetDurationMs: persona.durationMin * 60_000,
    timeLimitMin: challenge.timeLimitMin,
  });
  const [closed] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (closed?.phase === "expired" && closed.deadlineAt) {
    // The expiry happened at the deadline, not when the script noticed it.
    await db
      .update(integrityEvents)
      .set({ createdAt: closed.deadlineAt })
      .where(
        and(eq(integrityEvents.sessionId, sessionId), eq(integrityEvents.type, "time_expired")),
      );
  }

  const record = await scoreSession(sessionId, { force: true });
  if (record.status !== "completed") {
    throw new Error(`${persona.name}: scoring ${record.status}: ${record.error ?? "no error recorded"}`);
  }
  const component = (key: string) =>
    record.breakdown.components.find((entry) => entry.key === key)?.score ?? 0;
  const efficiency = record.breakdown.tokenEfficiency;
  const meta = record.breakdown.meta;
  return {
    key: persona.key,
    sessionId,
    name: persona.name,
    challenge: challenge.slug,
    language: persona.language,
    phase: closed?.phase ?? "unknown",
    total: record.totalOverridden ?? record.total,
    targetTotal: persona.targetTotal,
    promptQuality: component("prompt_quality"),
    promptImprovement: component("prompt_improvement"),
    testCases: component("test_cases"),
    debugTestCases: component("debug_test_cases"),
    tokensUsed: efficiency?.used ?? 0,
    savingsPct: efficiency?.savingsPct ?? 0,
    defectFixed: !meta.debugAttempted ? "n/a" : meta.debugResolved ? "yes" : "no",
  };
}

/**
 * Deletes the synthetic sessions and recreates the five personas through the
 * real engine. Idempotent: running it twice leaves exactly five sessions.
 */
export async function seedSyntheticCandidates(
  log: (line: string) => void = () => {},
  only?: string[],
): Promise<SyntheticRow[]> {
  const restore = forceMockProvider();
  try {
    const removed = await deleteSyntheticSessions();
    log(`Removed ${removed} synthetic session${removed === 1 ? "" : "s"}.`);
    const rows: SyntheticRow[] = [];
    for (const persona of SYNTHETIC_PERSONAS) {
      if (only && !only.includes(persona.key)) continue;
      rows.push(await playPersona(persona, log));
    }
    return rows;
  } finally {
    restore();
  }
}

export async function listSyntheticSessionIds(): Promise<string[]> {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.isSynthetic, true))
    .orderBy(sessions.createdAt);
  return rows.map((row) => row.id);
}