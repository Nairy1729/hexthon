import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { sessions, tokenLedger, type ContextSummary } from "@/lib/db/schema";
import { needsFreshSummary, summaryTarget } from "../techniques/rolling_summary";
import type { TurnInput } from "../types";
import { generateSummary, type GeneratedSummary, type SummaryDeps } from "./generate";

/**
 * Stores the summary on the session. A model-written summary also writes a
 * `summarize` ledger row. It is not billable to the candidate: it is optimizer
 * overhead, subtracted from the savings the candidate sees.
 */
export async function persistSummary(
  sessionId: string,
  generated: GeneratedSummary,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(sessions)
      .set({ contextSummary: generated.summary, updatedAt: new Date() })
      .where(eq(sessions.id, sessionId));
    if (!generated.usage) return;
    const { promptTokens, completionTokens, provider, model, costUsd } = generated.usage;
    await tx.insert(tokenLedger).values({
      sessionId,
      promptTurnId: null,
      requestType: "summarize",
      provider,
      model,
      rawTokensEstimated: promptTokens,
      actualTokens: promptTokens + completionTokens,
      promptTokens,
      completionTokens,
      savedTokens: 0,
      techniques: ["rolling_summary"],
      billableToCandidate: false,
      estimatedCostUsd: costUsd.toFixed(6),
    });
  });
}

/**
 * Makes sure the stored summary is fresh enough for the next request. Returns
 * the summary to use, or null when none is needed. Regenerates at most once
 * per 2 new turns. Never throws: a failure leaves the stored summary alone and
 * `buildContext` builds an extractive one inline.
 */
export async function ensureSummary(
  sessionId: string,
  turns: TurnInput[],
  stored: ContextSummary | null,
  deps: SummaryDeps = {},
): Promise<ContextSummary | null> {
  const target = summaryTarget(turns.length);
  if (target === null) return stored;
  if (!needsFreshSummary(turns.length, stored)) return stored;
  try {
    const generated = await generateSummary(turns, target, deps);
    await persistSummary(sessionId, generated);
    return generated.summary;
  } catch (error) {
    console.error("ensureSummary: could not persist the summary", error);
    return stored;
  }
}
