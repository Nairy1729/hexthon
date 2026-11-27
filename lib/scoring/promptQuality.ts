import { CRITERION_KEYS, evaluatePrompts, heuristicEvidence, type CriterionKey } from "./heuristics";
import { clamp, roundHalfUp } from "./text";
import {
  DEFAULT_MAX,
  RUBRIC_DIMENSIONS,
  type ComponentResult,
  type Criterion,
  type GraderResult,
  type RubricDimension,
  type ScoringInput,
} from "./types";

const HEURISTIC_LABELS: Record<CriterionKey, string> = {
  specificity: "Specificity",
  constraints: "Constraints and edge cases",
  examples: "Examples and test references",
  conciseness: "Conciseness",
};

const RUBRIC_LABELS: Record<RubricDimension, string> = {
  clarity: "Rubric: Clarity",
  completeness: "Rubric: Completeness",
  actionability: "Rubric: Actionability",
  contextEfficiency: "Rubric: Context efficiency",
};

/**
 * Prompt Quality (40): a heuristic half (four criteria, 0-5 each, averaged over
 * prompts) and an LLM rubric half (four dimensions, 0-5 each). Eight criteria,
 * each rounded half up to an integer, then summed.
 */
export function scorePromptQuality(input: ScoringInput, grader: GraderResult): ComponentResult {
  if (input.turns.length === 0) {
    return {
      key: "prompt_quality",
      score: 0,
      max: DEFAULT_MAX.prompt_quality,
      criteria: [
        {
          label: "Prompts sent",
          points: 0,
          max: DEFAULT_MAX.prompt_quality,
          evidence: "No prompts sent; solution written manually. 0 prompts recorded.",
        },
      ],
    };
  }

  const evaluation = evaluatePrompts(input);
  const evidence = heuristicEvidence(evaluation);
  const criteria: Criterion[] = [];
  for (const key of CRITERION_KEYS) {
    criteria.push({
      label: HEURISTIC_LABELS[key],
      points: clamp(roundHalfUp(evaluation.averages[key]), 0, 5),
      max: 5,
      evidence: evidence[key],
    });
  }
  for (const dimension of RUBRIC_DIMENSIONS) {
    criteria.push({
      label: RUBRIC_LABELS[dimension],
      points: clamp(Math.round(grader.scores[dimension]), 0, 5),
      max: 5,
      evidence: grader.rationale[dimension],
    });
  }
  return {
    key: "prompt_quality",
    score: criteria.reduce((sum, criterion) => sum + criterion.points, 0),
    max: DEFAULT_MAX.prompt_quality,
    criteria,
  };
}
