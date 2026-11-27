import { eq } from "drizzle-orm";
import { isActivePhase, SessionNotFound } from "@/lib/session/engine";
import { scorecards, tokenLedger } from "@/lib/db/schema";
import type {
  GraderMode,
  ScoreComponentKey,
  ScoreOverride,
  ScorecardBreakdown,
  TokenEfficiency,
} from "@/lib/db/schema";
import { gradePrompts } from "./grader";
import { computeScorecard } from "./index";
import {
  overriddenTotal,
  reconcileOverrides,
  removeOverride,
  setOverride,
  validateOverride,
} from "./overrides";
import { loadRedactionContext, loadScoringInput } from "./load";
import { DEFAULT_WEIGHTS } from "./weights";
import {
  buildScorecardView,
  toScorecardDto,
  type Audience,
  type ScorecardDto,
  type ScorecardRecord,
  type ScorecardView,
} from "./view";
import type { GraderResult, GraderUsage, ScoringInput } from "./types";

/** The session is still open, so there is nothing final to score. Maps to HTTP 409. */
export class SessionNotClosed extends Error {
  constructor(sessionId: string) {
    super(`Session ${sessionId} is still open; it is scored when it is submitted or expires.`);
    this.name = "SessionNotClosed";
  }
}

export class ScorecardNotFound extends Error {
  constructor(sessionId: string) {
    super(`Session ${sessionId} has no scorecard yet.`);
    this.name = "ScorecardNotFound";
  }
}

/** The override was refused; the message is safe to show. */
export class OverrideRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OverrideRejected";
  }
}

export type CompletedWrite = {
  breakdown: ScorecardBreakdown;
  graderMode: GraderMode;
  computedAt: Date;
  version: number;
  /** The overrides reconciled with this computation. */
  overrides: ScoreOverride[];
  totalOverridden: number | null;
};

export interface ScoreStore {
  loadInput(sessionId: string): Promise<ScoringInput | null>;
  getRecord(sessionId: string): Promise<ScorecardRecord | null>;
  /** Creates the row as pending, or flips an existing row to pending and clears its error. */
  upsertPending(sessionId: string): Promise<ScorecardRecord>;
  saveCompleted(sessionId: string, write: CompletedWrite): Promise<ScorecardRecord>;
  saveFailed(sessionId: string, error: string): Promise<ScorecardRecord>;
  /** A grading call is platform cost: a `grade` ledger row that is not billable and never touches `tokensUsed`. */
  recordGradeUsage(sessionId: string, usage: GraderUsage): Promise<void>;
  saveNote(sessionId: string, note: string | null): Promise<ScorecardRecord | null>;
  saveOverrides(
    sessionId: string,
    overrides: ScoreOverride[],
    totalOverridden: number | null,
  ): Promise<ScorecardRecord | null>;
}

export type ScoringDeps = {
  grade?: (input: ScoringInput) => Promise<GraderResult>;
  /** Serializes work per session. The default shares the execution queue's per-session lock. */
  lock?: <T>(sessionId: string, fn: () => Promise<T>) => Promise<T>;
  clock?: () => Date;
  log?: (message: string, error?: unknown) => void;
};

const LOCK_WAIT_MS = 60_000;
const LOCK_POLL_MS = 250;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits for a run in flight for this session, then holds the same lock the runs use. */
async function queueLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const { enqueueRun, RunInProgressError } = await import("@/lib/execution/queue");
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      return await enqueueRun(sessionId, fn);
    } catch (error) {
      if (!(error instanceof RunInProgressError) || Date.now() > giveUpAt) throw error;
      await sleep(LOCK_POLL_MS);
    }
  }
}

/** What a pending row stores before there is a score. */
export function emptyBreakdown(): { breakdown: ScorecardBreakdown; tokenEfficiency: TokenEfficiency } {
  const tokenEfficiency: TokenEfficiency = {
    budget: 0,
    used: 0,
    saved: 0,
    savingsPct: 0,
    costUsd: 0,
    badge: "lean",
    turns: 0,
    avgTokensPerTurn: 0,
  };
  return {
    tokenEfficiency,
    breakdown: {
      total: 0,
      components: [],
      tokenEfficiency,
      meta: {
        graderMode: "heuristic_fallback",
        rubricWeights: DEFAULT_WEIGHTS,
        integrityCounts: {},
        timeUsedSec: 0,
        phaseReached: "generating",
        debugAttempted: false,
        debugResolved: false,
        rawScores: {
          prompt_quality: { score: 0, max: 40 },
          prompt_improvement: { score: 0, max: 10 },
          test_cases: { score: 0, max: 30 },
          debug_test_cases: { score: 0, max: 20 },
        },
      },
    },
  };
}

export function createScoringService(store: ScoreStore, deps: ScoringDeps = {}) {
  const grade = deps.grade ?? ((input: ScoringInput) => gradePrompts(input));
  const lock = deps.lock ?? queueLock;
  const clock = deps.clock ?? (() => new Date());
  const log = deps.log ?? ((message: string, error?: unknown) => console.error(message, error));
  const inFlight = new Map<string, Promise<ScorecardRecord>>();

  async function compute(sessionId: string): Promise<ScorecardRecord> {
    const input = await store.loadInput(sessionId);
    if (!input) throw new SessionNotFound(sessionId);
    if (isActivePhase(input.session.phase) || input.session.phase === "not_started") {
      throw new SessionNotClosed(sessionId);
    }
    const previous = await store.getRecord(sessionId);
    await store.upsertPending(sessionId);
    try {
      const grader = await grade(input);
      const breakdown = computeScorecard(input, grader);
      if (grader.usage) await store.recordGradeUsage(sessionId, grader.usage);
      // Overrides survive a recompute: applied on top of the fresh numbers.
      const overrides = reconcileOverrides(breakdown.components, previous?.overrides ?? []);
      return await store.saveCompleted(sessionId, {
        breakdown,
        graderMode: grader.mode,
        computedAt: clock(),
        version: previous?.computedAt ? previous.version + 1 : 1,
        overrides,
        totalOverridden: overriddenTotal(breakdown.components, overrides),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "scoring failed";
      log(`scoring: session ${sessionId} failed: ${message}`, error);
      return store.saveFailed(sessionId, message);
    }
  }

  /**
   * Scores a closed session. A completed scorecard is returned as is unless
   * `force`. Calls for one session are serialized: a call that arrives while
   * one is running joins it, but a forced call waits for it and then computes
   * again, because the data may have changed since the running one read it.
   * A scoring error is stored on the row (status `failed`) and returned, not
   * thrown; an open or unknown session throws.
   */
  function scoreSession(
    sessionId: string,
    options: { force?: boolean } = {},
  ): Promise<ScorecardRecord> {
    const running = inFlight.get(sessionId);
    if (running) {
      if (!options.force) return running;
      return running.catch(() => undefined).then(() => scoreSession(sessionId, options));
    }
    const job = (async () => {
      if (!options.force) {
        const existing = await store.getRecord(sessionId);
        if (existing?.status === "completed") return existing;
      }
      return lock(sessionId, () => compute(sessionId));
    })().finally(() => {
      inFlight.delete(sessionId);
    });
    inFlight.set(sessionId, job);
    return job;
  }

  /** Scores in the background: never awaited, never throws. */
  function scoreInBackground(sessionId: string, options: { force?: boolean } = {}): void {
    scoreSession(sessionId, options).catch((error: unknown) => {
      log(`scoring: session ${sessionId} could not be scored`, error);
    });
  }

  async function getRecord(sessionId: string): Promise<ScorecardRecord | null> {
    return store.getRecord(sessionId);
  }

  /** The scorecard state for polling: `null` when no row exists yet. Redacted for a candidate. */
  async function getScorecardDto(
    sessionId: string,
    audience: Audience,
    loadContext: typeof loadRedactionContext = loadRedactionContext,
  ): Promise<ScorecardDto | null> {
    const record = await store.getRecord(sessionId);
    if (!record) return null;
    const context = audience === "candidate" ? await loadContext(sessionId) : null;
    return toScorecardDto(record, audience, context);
  }

  /** The full page view. Null when there is no completed scorecard. */
  async function getScorecardView(sessionId: string, audience: Audience): Promise<ScorecardView | null> {
    const record = await store.getRecord(sessionId);
    if (!record || record.status !== "completed") return null;
    const input = await store.loadInput(sessionId);
    if (!input) return null;
    return buildScorecardView({ input, record, audience });
  }

  async function saveEvaluatorNote(sessionId: string, note: string | null): Promise<ScorecardRecord> {
    const saved = await store.saveNote(sessionId, note);
    if (!saved) throw new ScorecardNotFound(sessionId);
    return saved;
  }

  /** Why an override was refused, as an error the action turns into a field message. */
  async function overrideScore(
    sessionId: string,
    input: { component: ScoreComponentKey; value: number; reason: string; persona: string },
  ): Promise<ScorecardRecord> {
    const record = await store.getRecord(sessionId);
    if (!record || record.status !== "completed") throw new ScorecardNotFound(sessionId);
    const component = record.breakdown.components.find((item) => item.key === input.component);
    const problem = validateOverride(component, input.value, input.reason);
    if (problem || !component) throw new OverrideRejected(problem ?? "Unknown component.");
    const overrides = setOverride(record.overrides, {
      component: input.component,
      original: component.score,
      value: input.value,
      reason: input.reason.trim(),
      persona: input.persona,
      at: clock().toISOString(),
    });
    const saved = await store.saveOverrides(
      sessionId,
      overrides,
      overriddenTotal(record.breakdown.components, overrides),
    );
    if (!saved) throw new ScorecardNotFound(sessionId);
    return saved;
  }

  async function clearOverride(sessionId: string, component: ScoreComponentKey): Promise<ScorecardRecord> {
    const record = await store.getRecord(sessionId);
    if (!record) throw new ScorecardNotFound(sessionId);
    const overrides = removeOverride(record.overrides, component);
    const saved = await store.saveOverrides(
      sessionId,
      overrides,
      overriddenTotal(record.breakdown.components, overrides),
    );
    if (!saved) throw new ScorecardNotFound(sessionId);
    return saved;
  }

  return {
    scoreSession,
    scoreInBackground,
    getRecord,
    getScorecardDto,
    getScorecardView,
    saveEvaluatorNote,
    overrideScore,
    clearOverride,
  };
}

// ---------------------------------------------------------------------------
// The Drizzle store. The database is imported lazily so the service logic can
// be tested without DATABASE_URL.

type ScorecardRow = typeof scorecards.$inferSelect;

function toRecord(row: ScorecardRow): ScorecardRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    status: row.status,
    total: row.total,
    promptQuality: row.promptQuality,
    promptImprovement: row.promptImprovement,
    testCases: row.testCases,
    debugTestCases: row.debugTestCases,
    breakdown: row.breakdown,
    tokenEfficiency: row.tokenEfficiency,
    graderMode: row.graderMode,
    computedAt: row.computedAt,
    error: row.error,
    version: row.version,
    evaluatorNote: row.evaluatorNote,
    overrides: row.overrides,
    totalOverridden: row.totalOverridden,
  };
}

async function getDb() {
  const { db } = await import("@/lib/db");
  return db;
}

async function readRow(sessionId: string): Promise<ScorecardRow | null> {
  const db = await getDb();
  const [row] = await db.select().from(scorecards).where(eq(scorecards.sessionId, sessionId)).limit(1);
  return row ?? null;
}

const drizzleStore: ScoreStore = {
  loadInput: loadScoringInput,
  async getRecord(sessionId) {
    const row = await readRow(sessionId);
    return row ? toRecord(row) : null;
  },
  async upsertPending(sessionId) {
    const db = await getDb();
    const empty = emptyBreakdown();
    const [row] = await db
      .insert(scorecards)
      .values({
        sessionId,
        total: 0,
        promptQuality: 0,
        promptImprovement: 0,
        testCases: 0,
        debugTestCases: 0,
        breakdown: empty.breakdown,
        tokenEfficiency: empty.tokenEfficiency,
        status: "pending",
      })
      .onConflictDoUpdate({
        target: scorecards.sessionId,
        set: { status: "pending", error: null, updatedAt: new Date() },
      })
      .returning();
    if (!row) throw new Error(`Could not create a scorecard row for session ${sessionId}.`);
    return toRecord(row);
  },
  async saveCompleted(sessionId, write) {
    const db = await getDb();
    const byKey = (key: string) => write.breakdown.components.find((component) => component.key === key)?.score ?? 0;
    const [row] = await db
      .update(scorecards)
      .set({
        status: "completed",
        total: write.breakdown.total,
        promptQuality: byKey("prompt_quality"),
        promptImprovement: byKey("prompt_improvement"),
        testCases: byKey("test_cases"),
        debugTestCases: byKey("debug_test_cases"),
        breakdown: write.breakdown,
        tokenEfficiency: write.breakdown.tokenEfficiency,
        graderMode: write.graderMode,
        computedAt: write.computedAt,
        error: null,
        version: write.version,
        overrides: write.overrides,
        totalOverridden: write.totalOverridden,
        updatedAt: new Date(),
      })
      .where(eq(scorecards.sessionId, sessionId))
      .returning();
    if (!row) throw new Error(`Scorecard row for session ${sessionId} disappeared while scoring.`);
    return toRecord(row);
  },
  async saveFailed(sessionId, error) {
    const db = await getDb();
    const [row] = await db
      .update(scorecards)
      .set({ status: "failed", error, updatedAt: new Date() })
      .where(eq(scorecards.sessionId, sessionId))
      .returning();
    if (row) return toRecord(row);
    const created = await drizzleStore.upsertPending(sessionId);
    return { ...created, status: "failed", error };
  },
  async recordGradeUsage(sessionId, usage) {
    const db = await getDb();
    await db.insert(tokenLedger).values({
      sessionId,
      requestType: "grade",
      provider: usage.provider,
      model: usage.model,
      rawTokensEstimated: usage.promptTokens,
      actualTokens: usage.promptTokens + usage.completionTokens,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      savedTokens: 0,
      techniques: [],
      billableToCandidate: false,
      estimatedCostUsd: usage.costUsd.toFixed(6),
    });
  },
  async saveOverrides(sessionId, overrides, totalOverridden) {
    const db = await getDb();
    const [row] = await db
      .update(scorecards)
      .set({ overrides, totalOverridden, updatedAt: new Date() })
      .where(eq(scorecards.sessionId, sessionId))
      .returning();
    return row ? toRecord(row) : null;
  },
  async saveNote(sessionId, note) {
    const db = await getDb();
    const [row] = await db
      .update(scorecards)
      .set({ evaluatorNote: note, updatedAt: new Date() })
      .where(eq(scorecards.sessionId, sessionId))
      .returning();
    return row ? toRecord(row) : null;
  },
};

/** The store the app uses; exported for the command-line script, which has no run queue to share. */
export const drizzleScoreStore = drizzleStore;

const service = createScoringService(drizzleStore);

export const scoreSession = service.scoreSession;
export const scoreInBackground = service.scoreInBackground;
export const getScorecardRecord = service.getRecord;
export const getScorecardDto = service.getScorecardDto;
export const getScorecardView = service.getScorecardView;
export const saveEvaluatorNote = service.saveEvaluatorNote;
export const overrideScore = service.overrideScore;
export const clearScoreOverride = service.clearOverride;
