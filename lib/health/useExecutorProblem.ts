"use client";

import { useEffect, useState } from "react";
import { SERVICE_FAILURE_EVENT } from "./client";
import type { HealthPart } from "./executor";
import { describeHealth, type HealthReport } from "./report";

const POLL_MS = 30_000;

/**
 * The reason the code executor cannot run tests right now, or null when it
 * can. Polls /api/health every 30 s and re-checks the moment a run answers 503.
 */
export function useExecutorProblem(): string | null {
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        const report = (await response.json()) as HealthReport;
        if (cancelled) return;
        setProblem(report.failing.includes("executor") ? describeHealth(report) : null);
      } catch {
        // An unreachable server is the nav pill's problem, not the executor's.
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    const onFailure = (event: Event) => {
      if ((event as CustomEvent<HealthPart>).detail === "executor") void poll();
    };
    window.addEventListener(SERVICE_FAILURE_EVENT, onFailure);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(SERVICE_FAILURE_EVENT, onFailure);
    };
  }, []);

  return problem;
}
