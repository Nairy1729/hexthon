import { renderSummary } from "../context/format";
import { countMessages } from "../estimate";
import { extractiveSummary } from "../summary/extractive";
import type { ContextDraft, ContextSummary, Technique, TechniqueEnv } from "../types";

/** The summary starts once more than 3 turns precede the new prompt. */
export const SUMMARY_MIN_PRIOR_TURNS = 3;
/** The last 2 turns always stay verbatim. */
export const VERBATIM_TURNS = 2;
/** A stored summary is reused until it lags by 2 or more turns. */
export const MAX_SUMMARY_LAG = 2;

/** The position of the last turn the summary must cover, or null when no summary is needed. */
export function summaryTarget(priorTurns: number): number | null {
  if (priorTurns <= SUMMARY_MIN_PRIOR_TURNS) return null;
  return priorTurns - VERBATIM_TURNS - 1;
}

/**
 * The stored summary when it is still fresh enough: it covers at least
 * `target - 1` and never reaches into the last 2 turns. A summary is
 * regenerated at most once per 2 new turns.
 */
export function reusableSummary(
  stored: ContextSummary | null,
  target: number,
): ContextSummary | null {
  if (!stored) return null;
  const lag = target - stored.upToTurnIndex;
  return lag >= 0 && lag < MAX_SUMMARY_LAG ? stored : null;
}

/** True when `ensureSummary` should produce a fresh summary before the request is built. */
export function needsFreshSummary(
  priorTurns: number,
  stored: ContextSummary | null,
): boolean {
  const target = summaryTarget(priorTurns);
  return target !== null && reusableSummary(stored, target) === null;
}

/**
 * Replaces turns older than the last 2 with one structured message. The
 * stored summary is used when fresh; otherwise an extractive one is built
 * inline (dry runs). The summary is skipped when it would not be smaller.
 */
export function apply(draft: ContextDraft, env: TechniqueEnv): ContextDraft {
  const target = summaryTarget(env.turns.length);
  if (target === null) return draft;
  const summary =
    reusableSummary(env.storedSummary, target) ??
    extractiveSummary(env.turns, target, new Date(0));
  const coveredPairs = summary.upToTurnIndex + 1;
  const replaced = draft.history.slice(0, coveredPairs * 2);
  const message = renderSummary(summary);
  const before = countMessages(replaced);
  const after = countMessages([{ role: "user", content: message }]);
  if (after >= before) {
    return {
      ...draft,
      notes: [
        ...draft.notes,
        `rolling_summary: skipped, summary is ${after} tokens against ${before} for ${coveredPairs} turns`,
      ],
    };
  }
  return {
    ...draft,
    summary: message,
    history: draft.history.slice(coveredPairs * 2),
    usedSummary: summary,
    techniques: [...draft.techniques, "rolling_summary"],
    notes: [
      ...draft.notes,
      `rolling_summary: turns 0-${summary.upToTurnIndex} replaced by a ${after}-token ${summary.source} summary (${before} tokens)`,
    ],
  };
}

export const rollingSummary: Technique = { key: "rolling_summary", apply };
