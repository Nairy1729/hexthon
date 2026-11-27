import type { ExecutionResult } from "@/lib/db/schema";
import type { ComponentResult, Criterion, ScoringInput, ScoringRun } from "./types";
import { DEFAULT_MAX } from "./types";
import { matchesWordStart, plural, roundHalfUp } from "./text";

const REGRESSION_MAX = 10;
const SUITE_MAX = 6;
const LOCALIZATION_EFFICIENCY_MAX = 4;

export type DebugScore = {
  component: ComponentResult;
  /** A defect was injected and the candidate prompted or ran tests afterwards. */
  attempted: boolean;
  resolved: boolean;
};

function zeroed(evidence: string): ComponentResult {
  return {
    key: "debug_test_cases",
    score: 0,
    max: DEFAULT_MAX.debug_test_cases,
    criteria: [
      { label: "Regression fixed", points: 0, max: REGRESSION_MAX, evidence },
      { label: "Full suite green at resubmission", points: 0, max: SUITE_MAX, evidence },
      { label: "Localization and efficiency", points: 0, max: LOCALIZATION_EFFICIENCY_MAX, evidence },
    ],
  };
}

function failedIds(results: ExecutionResult[]): Set<string> {
  return new Set(results.filter((result) => !result.passed).map((result) => result.testCaseId));
}

/** Efficiency points: 2 for 3 or fewer debug prompts, 1 for 4 or 5, 0 from 6. */
export function efficiencyPoints(debugPrompts: number): number {
  if (debugPrompts <= 3) return 2;
  return debugPrompts <= 5 ? 1 : 0;
}

/**
 * Debug Test Cases (20): regression fixed 10, full suite green 6,
 * localization and efficiency 4. The injection baseline run defines the set of
 * failing tests and is never counted as a debug run.
 */
export function scoreDebugTestCases(input: ScoringInput): DebugScore {
  const baseline = input.runs.find((run) => run.isInjectionBaseline) ?? null;
  const debugTurns = input.turns.filter((turn) => turn.phase === "debugging");
  const debugRuns = input.runs.filter(
    (run) => run.phase === "debugging" && !run.isInjectionBaseline && run.results.length > 0,
  );

  if (baseline === null) {
    return {
      component: zeroed(
        "Debugging phase not attempted (submitted from the generation phase). 0 debugging prompts, 0 debugging runs.",
      ),
      attempted: false,
      resolved: false,
    };
  }

  const attempted = debugTurns.length > 0 || debugRuns.length > 0;
  const finalRun: ScoringRun | null = debugRuns[debugRuns.length - 1] ?? null;
  if (finalRun === null) {
    const failing = baseline.results.filter((result) => !result.passed).length;
    return {
      component: zeroed(
        `No test runs after the defect was introduced. 0 runs in the debugging phase; the baseline failed ${failing} of ${baseline.totalCount} tests.`,
      ),
      attempted,
      resolved: false,
    };
  }

  const resolved = input.session.debugResolvedAt !== null;
  const baselineFailed = failedIds(baseline.results);
  const finalFailed = failedIds(finalRun.results);
  const nameOf = new Map(
    [...baseline.results, ...finalRun.results].map((result) => [result.testCaseId, result.name]),
  );
  const fixed = [...baselineFailed].filter((id) => !finalFailed.has(id));
  const unfixed = [...baselineFailed].filter((id) => finalFailed.has(id));
  const names = (ids: string[]) => ids.map((id) => nameOf.get(id) ?? id);

  const regressionPoints =
    baselineFailed.size === 0
      ? REGRESSION_MAX
      : roundHalfUp((fixed.length / baselineFailed.size) * REGRESSION_MAX);
  const regression: Criterion = {
    label: "Regression fixed",
    points: regressionPoints,
    max: REGRESSION_MAX,
    evidence:
      baselineFailed.size === 0
        ? `The baseline run failed 0 tests; nothing to fix.`
        : `Fixed ${fixed.length} of ${baselineFailed.size} tests that failed after injection${
            fixed.length > 0 ? `: fixed ${names(fixed).join(", ")}` : ""
          }${unfixed.length > 0 ? `${fixed.length > 0 ? ";" : ":"} still failing ${names(unfixed).join(", ")}` : ""}.`,
  };

  const suiteGreen = finalRun.totalCount > 0 && finalRun.passedCount === finalRun.totalCount;
  const suite: Criterion = {
    label: "Full suite green at resubmission",
    points: suiteGreen ? SUITE_MAX : 0,
    max: SUITE_MAX,
    evidence: `Final debug run (run ${finalRun.runNumber}) passed ${finalRun.passedCount} of ${finalRun.totalCount}.`,
  };

  // Localization: a debug prompt that names the defect's area, or a manual fix.
  const keywords = input.injectedTemplate?.localizationKeywords ?? [];
  let localization = 0;
  let localizationText: string;
  const hit = (() => {
    for (const turn of debugTurns) {
      const keyword = keywords.find((candidate) => matchesWordStart(turn.prompt, candidate));
      if (keyword !== undefined) return { turn, keyword };
    }
    return null;
  })();
  if (hit) {
    localization = 2;
    localizationText = `prompt ${hit.turn.turnIndex + 1} localized the defect (matched keyword "${hit.keyword}")`;
  } else if (resolved && debugTurns.length === 0) {
    localization = 2;
    localizationText = "fixed manually without prompting (0 debug prompts)";
  } else {
    localizationText = `none of ${plural(debugTurns.length, "debug prompt")} named where the defect is`;
  }

  const efficiency = efficiencyPoints(debugTurns.length);
  const injectedAt = baseline.createdAt.getTime();
  const resolvedText =
    resolved && input.session.debugResolvedAt
      ? `resolved ${Math.max(
          0,
          Math.round((input.session.debugResolvedAt.getTime() - injectedAt) / 1000),
        )} s after injection`
      : "not resolved";
  const localizationEfficiency: Criterion = {
    label: "Localization and efficiency",
    points: localization + efficiency,
    max: LOCALIZATION_EFFICIENCY_MAX,
    evidence: `Localization ${localization}/2: ${localizationText}. Efficiency ${efficiency}/2: ${plural(
      debugTurns.length,
      "debug prompt",
    )} (3 or fewer earns 2, 4 to 5 earns 1); ${resolvedText}.`,
  };

  const criteria = [regression, suite, localizationEfficiency];
  return {
    component: {
      key: "debug_test_cases",
      score: criteria.reduce((sum, criterion) => sum + criterion.points, 0),
      max: DEFAULT_MAX.debug_test_cases,
      criteria,
    },
    attempted,
    resolved,
  };
}
