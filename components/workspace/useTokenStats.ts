"use client";

import { useQuery } from "@tanstack/react-query";
import type { TokenStats } from "@/lib/tokens/ledger";

/** Under `["session", id]`, so every generate and run invalidation refreshes it. */
export const tokensKey = (sessionId: string) => ["session", sessionId, "tokens"] as const;

export const estimateKey = (sessionId: string, promptTokens: number) =>
  ["session", sessionId, "estimate", promptTokens] as const;

export type ContextEstimate = { request: number; raw: number; techniques: string[] };

async function fetchTokenStats(sessionId: string): Promise<TokenStats> {
  const response = await fetch(`/api/sessions/${sessionId}/tokens`);
  if (!response.ok) {
    throw new Error(`Loading token stats failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { stats: TokenStats };
  return data.stats;
}

export async function fetchContextEstimate(
  sessionId: string,
  promptTokens: number,
): Promise<ContextEstimate> {
  const response = await fetch(
    `/api/sessions/${sessionId}/context-estimate?promptTokens=${promptTokens}`,
  );
  if (!response.ok) {
    throw new Error(`Estimating the request failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { estimate: ContextEstimate };
  return data.estimate;
}

/** Live token stats. Pace changes with the clock, so it also refreshes every 30 s. */
export function useTokenStats(sessionId: string) {
  return useQuery({
    queryKey: tokensKey(sessionId),
    queryFn: () => fetchTokenStats(sessionId),
    refetchInterval: 30_000,
    staleTime: 5_000,
  });
}
