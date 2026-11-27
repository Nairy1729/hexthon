import { SHARED_EDGE_TERMS } from "@/lib/scoring/heuristics";
import { renderSummary } from "../context/format";
import { countTokens } from "../estimate";
import type { ContextSummary, TurnInput } from "../types";

export const SENTENCE_LIMIT = 120;
const MAX_DECISIONS = 6;
const MAX_FAILURES = 5;
const MAX_CONSTRAINTS = 6;

export function firstSentence(text: string, limit = SENTENCE_LIMIT): string {
  const flat = text.trim().replace(/\s+/g, " ");
  const match = /^(.+?[.!?])(\s|$)/.exec(flat);
  const sentence = match?.[1] ?? flat;
  return sentence.length > limit ? `${sentence.slice(0, limit - 1).trimEnd()}…` : sentence;
}

/**
 * The summary without a model: the first sentence of each older prompt, the
 * pass count after each turn, the failing public tests of the last older run,
 * and the edge-case terms the candidate mentioned. Used in mock mode, as the
 * fallback when the model call fails, and for dry-run estimates.
 */
export function extractiveSummary(
  turns: TurnInput[],
  upToPosition: number,
  now: Date,
): ContextSummary {
  const older = turns.slice(0, upToPosition + 1);
  const last = older[older.length - 1];
  const decisions = older.slice(-MAX_DECISIONS).map((turn) => {
    const pass =
      turn.passedCount !== undefined && turn.totalCount !== undefined
        ? ` (${turn.passedCount}/${turn.totalCount} pass)`
        : "";
    return `T${turn.turnIndex}: ${firstSentence(turn.prompt)}${pass}`;
  });
  const lastWithRun = [...older].reverse().find((turn) => turn.failingPublic !== undefined);
  const text = older.map((turn) => turn.prompt).join("\n");
  const constraints = SHARED_EDGE_TERMS.filter((term) =>
    new RegExp(`(^|[^a-z0-9_])${term}`, "i").test(text),
  ).slice(0, MAX_CONSTRAINTS);
  const summary: ContextSummary = {
    upToTurnIndex: last?.turnIndex ?? 0,
    goal: older[0] ? firstSentence(older[0].prompt) : "",
    decisions,
    openFailures: (lastWithRun?.failingPublic ?? []).slice(0, MAX_FAILURES),
    constraints,
    tokens: 0,
    generatedAt: now.toISOString(),
    source: "extractive",
  };
  return { ...summary, tokens: countTokens(renderSummary(summary)) };
}
