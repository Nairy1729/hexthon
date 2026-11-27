import type { ExecutionResult } from "@/lib/db/schema";
import type { FailingSummary } from "@/lib/ai/prompts";

/** What the candidate is told about the post-injection baseline run. */
export type DebugBaselineDto = {
  failed: number;
  total: number;
  publicFailed: number;
  hiddenFailed: number;
};

/** Debug progress for the banner, the submit dialog, and the closed view. */
export type DebugStateDto = {
  /** When the defect was injected. */
  injectedAt: string;
  debugStartedAt: string | null;
  debugResolvedAt: string | null;
  baseline: DebugBaselineDto | null;
  debugTurns: number;
  debugRuns: number;
};

export function summarizeBaseline(results: ExecutionResult[]): DebugBaselineDto {
  const failedIn = (visibility: "public" | "hidden") =>
    results.filter((result) => result.visibility === visibility && !result.passed).length;
  const publicFailed = failedIn("public");
  const hiddenFailed = failedIn("hidden");
  return {
    failed: publicFailed + hiddenFailed,
    total: results.length,
    publicFailed,
    hiddenFailed,
  };
}

/**
 * Public failing test names and a hidden-failure count. This feeds the model
 * prompt, so hidden tests appear as a number only.
 */
export function failingSummaryFromResults(results: ExecutionResult[]): FailingSummary {
  return {
    passedCount: results.filter((result) => result.passed).length,
    totalCount: results.length,
    publicFailing: results
      .filter((result) => result.visibility === "public" && !result.passed)
      .map((result) => result.name),
    hiddenFailing: results.filter((result) => result.visibility === "hidden" && !result.passed)
      .length,
  };
}

export function secondsBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
}

export type DefectFixedLabel = "Yes" | "No" | "Not attempted";

/** Closed-session summary: no injection is "Not attempted". */
export function defectFixedLabel(debug: DebugStateDto | null): DefectFixedLabel {
  if (!debug) return "Not attempted";
  return debug.debugResolvedAt ? "Yes" : "No";
}
