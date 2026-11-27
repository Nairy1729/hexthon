import { scoreDebugTestCases } from "./debugTestCases";
import { scorePromptImprovement } from "./promptImprovement";
import { scorePromptQuality } from "./promptQuality";
import { scoreTestCases } from "./testCases";
import { computeTokenEfficiency } from "./tokenEfficiency";
import {
  DEFAULT_MAX,
  type ComponentResult,
  type GraderResult,
  type PhaseReached,
  type ScoreComponentKey,
  type ScorecardBreakdown,
  type ScoringInput,
} from "./types";
import { resolveWeights, scaleComponent, weightFor } from "./weights";

export * from "./types";
export { computeTokenEfficiency } from "./tokenEfficiency";

export function countIntegrityEvents(input: ScoringInput): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const event of input.integrityEvents) {
    counts[event.type] = (counts[event.type] ?? 0) + 1;
  }
  return counts;
}

/** The furthest phase the session reached before it closed. */
export function phaseReached(input: ScoringInput): PhaseReached {
  const { session } = input;
  const debugged =
    session.debugStartedAt !== null ||
    input.turns.some((turn) => turn.phase === "debugging") ||
    input.runs.some((run) => run.phase === "debugging" && !run.isInjectionBaseline);
  if (debugged) return "debugging";
  if (input.runs.some((run) => run.isInjectionBaseline)) return "bug_injected";
  if (
    session.phase === "tests_passing" ||
    input.integrityEvents.some((event) => event.type === "tests_passed")
  ) {
    return "tests_passing";
  }
  return "generating";
}

/**
 * Scores a session. Each component is computed at its default maximum
 * (40/10/30/20) and then rescaled to the challenge's rubric weights, so the
 * stored components carry `max = weight` and the raw values sit in `meta`.
 * Pure: the grader result is passed in.
 */
export function computeScorecard(input: ScoringInput, grader: GraderResult): ScorecardBreakdown {
  const debug = scoreDebugTestCases(input);
  const raw: ComponentResult[] = [
    scorePromptQuality(input, grader),
    scorePromptImprovement(input),
    scoreTestCases(input),
    debug.component,
  ];
  const { weights, warning } = resolveWeights(input.challenge.rubricWeights);
  const components = raw.map((component) => scaleComponent(component, weightFor(weights, component.key)));

  const rawScores = {} as Record<ScoreComponentKey, { score: number; max: number }>;
  for (const component of raw) {
    rawScores[component.key] = { score: component.score, max: DEFAULT_MAX[component.key] };
  }

  return {
    total: components.reduce((sum, component) => sum + component.score, 0),
    components,
    tokenEfficiency: computeTokenEfficiency(input),
    meta: {
      graderMode: grader.mode,
      rubricWeights: weights,
      integrityCounts: countIntegrityEvents(input),
      timeUsedSec: input.session.timeUsedSec,
      phaseReached: phaseReached(input),
      debugAttempted: debug.attempted,
      debugResolved: debug.resolved,
      rawScores,
      ...(warning ? { warning } : {}),
    },
  };
}
