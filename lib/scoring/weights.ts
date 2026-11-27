import type { RubricWeights } from "@/lib/db/schema";
import { roundHalfUp } from "./text";
import { DEFAULT_MAX, type ComponentResult, type Criterion, type ScoreComponentKey } from "./types";

export const DEFAULT_WEIGHTS: RubricWeights = {
  promptQuality: DEFAULT_MAX.prompt_quality,
  promptImprovement: DEFAULT_MAX.prompt_improvement,
  testCases: DEFAULT_MAX.test_cases,
  debugTestCases: DEFAULT_MAX.debug_test_cases,
};

const WEIGHT_FIELD: Record<ScoreComponentKey, keyof RubricWeights> = {
  prompt_quality: "promptQuality",
  prompt_improvement: "promptImprovement",
  test_cases: "testCases",
  debug_test_cases: "debugTestCases",
};

export function weightFor(weights: RubricWeights, key: ScoreComponentKey): number {
  return weights[WEIGHT_FIELD[key]];
}

export type ResolvedWeights = { weights: RubricWeights; warning?: string };

/** The challenge weights when they are finite, non-negative and sum to 100; otherwise the defaults. */
export function resolveWeights(candidate: RubricWeights): ResolvedWeights {
  const values = Object.values(WEIGHT_FIELD).map((field) => candidate[field]);
  const valid = values.every((value) => Number.isFinite(value) && value >= 0);
  const sum = values.reduce((total, value) => total + value, 0);
  if (valid && sum === 100) return { weights: { ...candidate } };
  return {
    weights: { ...DEFAULT_WEIGHTS },
    warning: valid
      ? `Rubric weights summed to ${sum}, not 100; the default 40/10/30/20 was used.`
      : "Rubric weights were not valid numbers; the default 40/10/30/20 was used.",
  };
}

/**
 * Splits `target` into integers in proportion to `exact`, so the parts add up
 * to `target` (largest remainder, ties to the earlier entry). With `caps`, no
 * part exceeds its cap.
 */
export function apportion(exact: number[], target: number, caps?: number[]): number[] {
  const floors = exact.map((value) => Math.floor(value + 1e-9));
  let remaining = target - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value + 1e-9) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const result = [...floors];
  // Hand out the leftover units by largest remainder, never past an entry's cap.
  let progressed = true;
  while (remaining > 0 && progressed) {
    progressed = false;
    for (const entry of order) {
      if (remaining <= 0) break;
      const current = result[entry.index] as number;
      if (caps && current >= (caps[entry.index] as number)) continue;
      result[entry.index] = current + 1;
      remaining -= 1;
      progressed = true;
    }
  }
  return result;
}

/**
 * Rescales a component from its default maximum to the challenge weight:
 * `score = round(raw / defaultMax * weight)`. Criteria are rescaled so their
 * points add up to the new score and their maxima to the new weight; evidence
 * is unchanged.
 */
export function scaleComponent(component: ComponentResult, weight: number): ComponentResult {
  const defaultMax = DEFAULT_MAX[component.key];
  if (weight === defaultMax) return component;

  const score = defaultMax === 0 ? 0 : roundHalfUp((component.score / defaultMax) * weight);
  const factor = defaultMax === 0 ? 0 : weight / defaultMax;
  const maxima = apportion(component.criteria.map((criterion) => criterion.max * factor), weight);
  const points = apportion(
    component.criteria.map((criterion) => criterion.points * factor),
    score,
    maxima,
  );
  const criteria: Criterion[] = component.criteria.map((criterion, index) => ({
    ...criterion,
    points: points[index] as number,
    max: maxima[index] as number,
  }));
  return { ...component, score, max: weight, criteria };
}
