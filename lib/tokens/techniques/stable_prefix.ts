import { countTokens } from "../estimate";
import type { ContextDraft, Technique, TechniqueEnv } from "../types";

export const OPENAI_CACHE_MIN_TOKENS = 1024;
export const GEMINI_CACHE_MIN_TOKENS = 2048;

const UNSTABLE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: "an ISO timestamp", pattern: /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/ },
  { label: "an epoch timestamp", pattern: /\b1\d{12}\b/ },
  { label: "a run or turn counter", pattern: /\b(run|turn|attempt) \d+ of \d+\b/i },
];

/** Labels of anything in the system prompt that would change between turns. */
export function findUnstableContent(system: string): string[] {
  return UNSTABLE_PATTERNS.filter(({ pattern }) => pattern.test(system)).map(
    ({ label }) => label,
  );
}

/**
 * OpenAI caches a prefix automatically from 1,024 tokens and Gemini 2.5 does
 * implicit caching from 2,048 (neither takes a marker). Anthropic and the mock
 * accept a marker at any size.
 */
export function cacheEligibility(
  system: string,
  provider: TechniqueEnv["provider"],
): { eligible: boolean; tokens: number } {
  const tokens = countTokens(system);
  const minimum =
    provider === "openai" ? OPENAI_CACHE_MIN_TOKENS : provider === "google" ? GEMINI_CACHE_MIN_TOKENS : 0;
  return { eligible: tokens >= minimum, tokens };
}

/**
 * Keeps the system prompt byte-identical across turns and marks it for
 * caching. Savings are measured from provider usage (`cachedTokens`), not
 * estimated here. The technique is recorded only when caching was eligible.
 */
export function apply(draft: ContextDraft, env: TechniqueEnv): ContextDraft {
  const notes = [...draft.notes];
  const unstable = findUnstableContent(draft.system);
  if (unstable.length > 0) {
    notes.push(`system_not_stable: contains ${unstable.join(", ")}`);
  }
  const { eligible, tokens } = cacheEligibility(draft.system, env.provider);
  if (!eligible) {
    notes.push(
      env.provider === "google"
        ? `cache_not_eligible: below Gemini implicit-caching minimum (system prompt is ${tokens} tokens, minimum ${GEMINI_CACHE_MIN_TOKENS})`
        : `cache_not_eligible: system prompt is ${tokens} tokens, below the ${OPENAI_CACHE_MIN_TOKENS}-token minimum`,
    );
    return { ...draft, notes };
  }
  return {
    ...draft,
    cacheSystem: unstable.length === 0,
    techniques: [...draft.techniques, "stable_prefix"],
    notes,
  };
}

export const stablePrefix: Technique = { key: "stable_prefix", apply };
