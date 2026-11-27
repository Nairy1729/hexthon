/**
 * Token ledger arithmetic. Savings are ALWAYS prompt-side:
 *
 * - rawTokensEstimated: prompt-side tokens a naive full-history request would cost
 * - promptTokens: prompt-side tokens actually sent
 * - completionTokens: output tokens
 * - actualTokens: promptTokens + completionTokens (the billed total)
 * - savedTokens: max(0, rawTokensEstimated - promptTokens)
 */
export type LedgerTokens = {
  rawTokensEstimated: number;
  promptTokens: number;
  completionTokens: number;
  actualTokens: number;
  savedTokens: number;
};

export function computeLedgerTokens(input: {
  rawTokensEstimated: number;
  promptTokens: number;
  completionTokens: number;
}): LedgerTokens {
  const { rawTokensEstimated, promptTokens, completionTokens } = input;
  return {
    rawTokensEstimated,
    promptTokens,
    completionTokens,
    actualTokens: promptTokens + completionTokens,
    savedTokens: Math.max(0, rawTokensEstimated - promptTokens),
  };
}
