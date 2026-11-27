type ModelPrice = {
  /** USD per 1,000,000 input tokens. */
  inputPerMillion: number;
  /** USD per 1,000,000 cached input tokens (prefix cache reads). */
  cachedInputPerMillion: number;
  /** USD per 1,000,000 output tokens. */
  outputPerMillion: number;
};

export const MODEL_PRICING: Record<string, ModelPrice> = {
  "gpt-4o-mini": {
    inputPerMillion: 0.15,
    cachedInputPerMillion: 0.075,
    outputPerMillion: 0.6,
  },
  "claude-3-5-haiku-latest": {
    inputPerMillion: 0.8,
    cachedInputPerMillion: 0.08,
    outputPerMillion: 4,
  },
  // The mock bills at gpt-4o-mini rates so the cost shown is realistic. The
  // UI labels it "estimated".
  "verdict-mock": {
    inputPerMillion: 0.15,
    cachedInputPerMillion: 0.075,
    outputPerMillion: 0.6,
  },
};

/**
 * `promptTokens` already includes `cachedTokens`. Cached tokens are billed at
 * the model's cached rate, the rest at the full input rate.
 */
export function estimateCostUsd(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
  cachedTokens = 0,
): number {
  const price = MODEL_PRICING[modelId];
  if (!price) return 0;
  const cached = Math.min(Math.max(0, cachedTokens), promptTokens);
  return (
    ((promptTokens - cached) * price.inputPerMillion +
      cached * price.cachedInputPerMillion +
      completionTokens * price.outputPerMillion) /
    1_000_000
  );
}
