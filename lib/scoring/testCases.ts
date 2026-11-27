import type { ComponentResult, Criterion, ScoringInput, ScoringRun } from "./types";
import { DEFAULT_MAX } from "./types";
import { roundHalfUp } from "./text";

const PRE_INJECTION_PHASES = new Set(["generating", "tests_passing"]);

/** Finished runs from before the defect was injected: the candidate's own runs only. */
export function preInjectionRuns(runs: ScoringRun[]): ScoringRun[] {
  return runs.filter(
    (run) =>
      !run.isInjectionBaseline && PRE_INJECTION_PHASES.has(run.phase) && run.results.length > 0,
  );
}

/** The run with the highest weighted score. The latest run wins ties. */
export function bestRunByWeightedScore(runs: ScoringRun[]): ScoringRun | null {
  let best: ScoringRun | null = null;
  for (const run of runs) {
    if (best === null || run.weightedScore >= best.weightedScore) best = run;
  }
  return best;
}

const PUBLIC_MAX = 10;
const HIDDEN_MAX = 20;

/** Test Cases (30): public tests 10, hidden tests weighted 20, on the best pre-injection run. */
export function scoreTestCases(input: ScoringInput): ComponentResult {
  const best = bestRunByWeightedScore(preInjectionRuns(input.runs));
  if (best === null) {
    const evidence = `No test runs before submission. 0 of ${input.testCases.length} tests were ever executed.`;
    return {
      key: "test_cases",
      score: 0,
      max: DEFAULT_MAX.test_cases,
      criteria: [
        { label: "Public tests", points: 0, max: PUBLIC_MAX, evidence },
        { label: "Hidden tests", points: 0, max: HIDDEN_MAX, evidence },
      ],
    };
  }

  const publicResults = best.results.filter((result) => result.visibility === "public");
  const hiddenResults = best.results.filter((result) => result.visibility === "hidden");

  const publicPassed = publicResults.filter((result) => result.passed).length;
  const publicPoints =
    publicResults.length === 0 ? 0 : roundHalfUp((publicPassed / publicResults.length) * PUBLIC_MAX);
  const publicFailed = publicResults.filter((result) => !result.passed).map((result) => result.name);
  const publicCriterion: Criterion = {
    label: "Public tests",
    points: publicPoints,
    max: PUBLIC_MAX,
    evidence:
      publicResults.length === 0
        ? `Run ${best.runNumber} contained 0 public tests.`
        : `Passed ${publicPassed} of ${publicResults.length} public tests on run ${best.runNumber}${
            publicFailed.length > 0 ? `: failed ${publicFailed.join(", ")}` : ""
          }.`,
  };

  const hiddenWeight = hiddenResults.reduce((sum, result) => sum + result.weight, 0);
  const hiddenPassedWeight = hiddenResults.reduce(
    (sum, result) => sum + (result.passed ? result.weight : 0),
    0,
  );
  const hiddenPassed = hiddenResults.filter((result) => result.passed).length;
  const hiddenPoints =
    hiddenWeight === 0 ? 0 : roundHalfUp((hiddenPassedWeight / hiddenWeight) * HIDDEN_MAX);
  const hiddenFailed = hiddenResults.filter((result) => !result.passed).map((result) => result.name);
  const hiddenCriterion: Criterion = {
    label: "Hidden tests",
    points: hiddenPoints,
    max: HIDDEN_MAX,
    evidence:
      hiddenResults.length === 0
        ? `Run ${best.runNumber} contained 0 hidden tests.`
        : `Passed ${hiddenPassed} of ${hiddenResults.length} hidden tests (weight ${hiddenPassedWeight} of ${hiddenWeight}) on run ${best.runNumber}${
            hiddenFailed.length > 0 ? `: failed ${hiddenFailed.join(", ")}` : ""
          }.`,
  };

  const criteria = [publicCriterion, hiddenCriterion];
  return {
    key: "test_cases",
    score: criteria.reduce((sum, criterion) => sum + criterion.points, 0),
    max: DEFAULT_MAX.test_cases,
    criteria,
  };
}
