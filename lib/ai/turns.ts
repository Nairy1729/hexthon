import { count, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  promptTurns,
  sessions,
  tokenLedger,
  type ContextBreakdown,
  type ContextStrategy,
  type HintShown,
  type TechniqueFlags,
} from "@/lib/db/schema";
import { hashCode } from "@/lib/tokens/context/build";
import { buildGenerateLedgerValues } from "@/lib/tokens/ledger";

export type PersistTurnInput = {
  sessionId: string;
  phase: (typeof sessions.$inferSelect)["phase"];
  prompt: string;
  responseText: string;
  codeSnapshot: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  latencyMs: number;
  rawTokensEstimated: number;
  provider: string;
  model: string;
  estimatedCostUsd: number;
  contextStrategy: ContextStrategy;
  techniques: string[];
  techniqueFlags: TechniqueFlags;
  contextBreakdown: ContextBreakdown;
  rawBreakdown: ContextBreakdown;
  hintsShown: HintShown[];
  /** The code the request carried, stored as the base for the next diff. Null when none was sent. */
  codeSent: string | null;
  assistantMode?: "clarify" | "partial" | "full" | null;
};

/**
 * Records one PromptTurn and its TokenLedger row, adds the actual tokens to
 * the session total, and remembers the code that was sent, all in one
 * transaction. `savedTokens` is the prompt-side saving,
 * `max(0, rawTokensEstimated - promptTokens)`.
 */
export async function persistTurn(
  input: PersistTurnInput,
): Promise<{ turnId: string; turnIndex: number; actualTokens: number }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ value: count() })
      .from(promptTurns)
      .where(eq(promptTurns.sessionId, input.sessionId));
    const turnIndex = existing?.value ?? 0;

    const [turn] = await tx
      .insert(promptTurns)
      .values({
        sessionId: input.sessionId,
        turnIndex,
        phase: input.phase,
        prompt: input.prompt,
        responseText: input.responseText,
        assistantMode: input.assistantMode ?? null,
        codeSnapshot: input.codeSnapshot,
        contextStrategy: input.contextStrategy,
        promptTokens: input.promptTokens,
        completionTokens: input.completionTokens,
        latencyMs: input.latencyMs,
        hintsShown: input.hintsShown,
      })
      .returning({ id: promptTurns.id });
    if (!turn) throw new Error("Failed to insert prompt turn");

    const ledger = buildGenerateLedgerValues({
      sessionId: input.sessionId,
      promptTurnId: turn.id,
      requestType: input.phase === "debugging" ? "debug" : "generate",
      provider: input.provider,
      model: input.model,
      promptTokens: input.promptTokens,
      completionTokens: input.completionTokens,
      cachedTokens: input.cachedTokens,
      estimatedCostUsd: input.estimatedCostUsd,
      rawTokensEstimated: input.rawTokensEstimated,
      techniques: input.techniques,
      techniqueFlags: input.techniqueFlags,
      contextBreakdown: input.contextBreakdown,
      rawBreakdown: input.rawBreakdown,
    });
    await tx.insert(tokenLedger).values(ledger);

    await tx
      .update(sessions)
      .set({
        tokensUsed: sql`${sessions.tokensUsed} + ${ledger.actualTokens}`,
        ...(input.codeSent !== null
          ? { lastCodeSent: input.codeSent, lastCodeSentHash: hashCode(input.codeSent) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(sessions.id, input.sessionId));

    return { turnId: turn.id, turnIndex, actualTokens: ledger.actualTokens };
  });
}
