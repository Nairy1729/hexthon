"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

export type ScorecardAudience = "candidate" | "evaluator";
export type ScorecardPollStatus = "pending" | "completed" | "failed";

type StatusResponse = { status: ScorecardPollStatus; error: string | null };

export const POLL_INTERVAL_MS = 2_000;
export const POLL_TIMEOUT_MS = 30_000;

async function fetchStatus(
  sessionId: string,
  audience: ScorecardAudience,
  retry: boolean,
): Promise<StatusResponse> {
  const params = new URLSearchParams({ audience });
  if (retry) params.set("retry", "1");
  const response = await fetch(`/api/sessions/${sessionId}/scorecard?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Checking the scorecard failed with status ${response.status}.`);
  }
  const data = (await response.json()) as StatusResponse;
  return { status: data.status, error: data.error };
}

/**
 * Polls the scorecard every 2 s until it is completed or failed, and gives up
 * after 30 s (`timedOut`). `retry()` restarts the poll and asks the server to
 * score again.
 */
export function useScorecardStatus(options: {
  sessionId: string;
  audience: ScorecardAudience;
  enabled?: boolean;
}) {
  const { sessionId, audience, enabled = true } = options;
  const [attempt, setAttempt] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const startedAt = useRef(Date.now());
  const retryNext = useRef(false);

  const query = useQuery({
    queryKey: ["scorecard", sessionId, audience, attempt],
    queryFn: () => {
      const retry = retryNext.current;
      retryNext.current = false;
      return fetchStatus(sessionId, audience, retry);
    },
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (current) => {
      const status = current.state.data?.status;
      if (status === "completed" || status === "failed") return false;
      return Date.now() - startedAt.current > POLL_TIMEOUT_MS ? false : POLL_INTERVAL_MS;
    },
  });

  const status = query.data?.status ?? null;
  const settled = status === "completed" || status === "failed";

  useEffect(() => {
    if (!enabled || settled) return;
    startedAt.current = Date.now();
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), POLL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [attempt, enabled, settled]);

  const retry = useCallback(() => {
    retryNext.current = true;
    setTimedOut(false);
    setAttempt((value) => value + 1);
  }, []);

  return {
    status,
    error: query.data?.error ?? null,
    requestError: query.isError ? query.error.message : null,
    timedOut: timedOut && !settled,
    retry,
  };
}