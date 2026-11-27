import type { ScoreComponent, ScoreComponentKey, ScoreOverride } from "@/lib/db/schema";

/**
 * Evaluator overrides. The computed breakdown is never changed: an override
 * is stored beside it and applied on top when the scorecard is shown or the
 * total is read. A recompute replaces the computed numbers, then reconciles
 * the overrides against them.
 */

export const OVERRIDE_REASON_MIN = 10;
export const OVERRIDE_REASON_MAX = 500;

export type EffectiveComponent = {
  key: ScoreComponentKey;
  /** The computed score, never changed by an override. */
  computed: number;
  /** The score in effect: the override value when there is one. */
  score: number;
  max: number;
  override: ScoreOverride | null;
};

/** The score in effect for every component, in the order the scorecard lists them. */
export function effectiveComponents(
  components: ScoreComponent[],
  overrides: ScoreOverride[],
): EffectiveComponent[] {
  return components.map((component) => {
    const override = overrides.find((entry) => entry.component === component.key) ?? null;
    return {
      key: component.key,
      computed: component.score,
      score: override ? Math.min(override.value, component.max) : component.score,
      max: component.max,
      override,
    };
  });
}

/** The total with overrides applied, or null when there are none. */
export function overriddenTotal(
  components: ScoreComponent[],
  overrides: ScoreOverride[],
): number | null {
  if (overrides.length === 0) return null;
  return effectiveComponents(components, overrides).reduce((sum, item) => sum + item.score, 0);
}

/** Why an override cannot be saved, or null when it can. */
export function validateOverride(
  component: ScoreComponent | undefined,
  value: number,
  reason: string,
): string | null {
  if (!component) return "That component does not exist on this scorecard.";
  if (!Number.isInteger(value) || value < 0 || value > component.max) {
    return `Enter a whole number from 0 to ${component.max}.`;
  }
  const trimmed = reason.trim();
  if (trimmed.length < OVERRIDE_REASON_MIN) {
    return `Give a reason of at least ${OVERRIDE_REASON_MIN} characters (${trimmed.length} so far).`;
  }
  if (trimmed.length > OVERRIDE_REASON_MAX) {
    return `Keep the reason under ${OVERRIDE_REASON_MAX} characters.`;
  }
  return null;
}

/** Adds an override, replacing an earlier one for the same component. */
export function setOverride(
  overrides: ScoreOverride[],
  entry: ScoreOverride,
): ScoreOverride[] {
  return [...overrides.filter((item) => item.component !== entry.component), entry];
}

export function removeOverride(
  overrides: ScoreOverride[],
  component: ScoreComponentKey,
): ScoreOverride[] {
  return overrides.filter((item) => item.component !== component);
}

/**
 * After a recompute: each override keeps its value and its reason, takes the
 * fresh computed score as `original`, and is clamped when the component's max
 * fell below it (and flagged `clamped`). An override for a component the new
 * breakdown does not have is dropped.
 */
export function reconcileOverrides(
  components: ScoreComponent[],
  overrides: ScoreOverride[],
): ScoreOverride[] {
  const next: ScoreOverride[] = [];
  for (const entry of overrides) {
    const component = components.find((item) => item.key === entry.component);
    if (!component) continue;
    const clamped = entry.value > component.max;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- drop the stale flag, it is recomputed below
    const { clamped: _previous, ...rest } = entry;
    next.push({
      ...rest,
      original: component.score,
      value: clamped ? component.max : entry.value,
      ...(clamped ? { clamped: true } : {}),
    });
  }
  return next;
}
