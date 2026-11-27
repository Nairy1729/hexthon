import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  executionRuns,
  promptTurns,
  sessions,
  tokenLedger,
  type ContextSummary,
  type ExecutionResult,
} from "@/lib/db/schema";
import { computeTokenStats, type StatsLedgerRow, type TokenStats } from "../ledger";
import type { RunSummary, TurnInput } from "../types";

export function summarizeResults(results: ExecutionResult[]): RunSummary {
  return {
    passedCount: results.filter((result) => result.passed).length,
    totalCount: results.length,
    publicFailing: results
      .filter((result) => result.visibility === "public" && !result.passed)
      .map((result) => result.name),
    hiddenFailing: results.filter((result) => result.visibility === "hidden" && !result.passed)
      .length,
  };
}

export type LoadedContextInputs = {
  turns: TurnInput[];
  lastRun: RunSummary | null;
  lastCodeSent: string | null;
  contextSummary: ContextSummary | null;
};

/**
 * Server-only. Everything `buildContext` needs from the database: finished
 * turns with the pass count of the last run after each, the latest run as a
 * candidate-safe summary (public names and a hidden count), and the stored
 * summary and last-sent code. The injection baseline run never counts.
 */
export async function loadContextInputs(sessionId: string): Promise<LoadedContextInputs> {
  const [turnRows, runRows, [session]] = await Promise.all([
    db
      .select({
        turnIndex: promptTurns.turnIndex,
        prompt: promptTurns.prompt,
        responseText: promptTurns.responseText,
      })
      .from(promptTurns)
      .where(eq(promptTurns.sessionId, sessionId))
      .orderBy(asc(promptTurns.turnIndex)),
    db
      .select({
        turnIndex: executionRuns.turnIndex,
        results: executionRuns.results,
        isBaseline: executionRuns.isInjectionBaseline,
      })
      .from(executionRuns)
      .where(and(eq(executionRuns.sessionId, sessionId), eq(executionRuns.status, "completed")))
      .orderBy(asc(executionRuns.createdAt)),
    db
      .select({
        contextSummary: sessions.contextSummary,
        lastCodeSent: sessions.lastCodeSent,
      })
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .limit(1),
  ]);

  const lastRunByTurn = new Map<number, RunSummary>();
  let lastRun: RunSummary | null = null;
  for (const run of runRows) {
    const summary = summarizeResults(run.results as ExecutionResult[]);
    lastRun = summary;
    if (!run.isBaseline && run.turnIndex !== null) lastRunByTurn.set(run.turnIndex, summary);
  }

  const turns = turnRows.map((turn): TurnInput => {
    const run = lastRunByTurn.get(turn.turnIndex);
    return {
      turnIndex: turn.turnIndex,
      prompt: turn.prompt,
      responseText: turn.responseText,
      ...(run
        ? {
            passedCount: run.passedCount,
            totalCount: run.totalCount,
            failingPublic: run.publicFailing,
          }
        : {}),
    };
  });
  return {
    turns,
    lastRun,
    lastCodeSent: session?.lastCodeSent ?? null,
    contextSummary: session?.contextSummary ?? null,
  };
}

/** Token stats for the meter, the scorecard and the pace line. Candidate-safe. */
export async function sessionTokenStats(
  sessionId: string,
  now: Date = new Date(),
): Promise<TokenStats | null> {
  const [session] = await db
    .select({
      tokenBudget: sessions.tokenBudget,
      startedAt: sessions.startedAt,
      deadlineAt: sessions.deadlineAt,
      budgetWarningsSent: sessions.budgetWarningsSent,
    })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!session) return null;

  const rows = await db
    .select({
      turnIndex: promptTurns.turnIndex,
      requestType: tokenLedger.requestType,
      billable: tokenLedger.billableToCandidate,
      rawTokensEstimated: tokenLedger.rawTokensEstimated,
      promptTokens: tokenLedger.promptTokens,
      completionTokens: tokenLedger.completionTokens,
      actualTokens: tokenLedger.actualTokens,
      cachedTokens: tokenLedger.cachedTokens,
      savedTokens: tokenLedger.savedTokens,
      techniques: tokenLedger.techniques,
      cost: tokenLedger.estimatedCostUsd,
    })
    .from(tokenLedger)
    .leftJoin(promptTurns, eq(promptTurns.id, tokenLedger.promptTurnId))
    .where(eq(tokenLedger.sessionId, sessionId))
    .orderBy(desc(tokenLedger.createdAt));

  const ledger: StatsLedgerRow[] = rows
    // Grading is platform cost, never the candidate's.
    .filter((row) => row.requestType !== "grade")
    .map((row) => ({
      turnIndex: row.turnIndex,
      requestType: row.requestType,
      billable: row.billable,
      rawTokensEstimated: row.rawTokensEstimated,
      promptTokens: row.promptTokens,
      completionTokens: row.completionTokens,
      actualTokens: row.actualTokens,
      cachedTokens: row.cachedTokens,
      savedTokens: row.savedTokens,
      techniques: row.techniques,
      costUsd: Number(row.cost),
    }));
  return computeTokenStats(ledger, session, now);
}
