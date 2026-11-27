import type { ExecutionResult } from "@/lib/db/schema";
import { bestRunByWeightedScore, preInjectionRuns } from "./testCases";
import { jaccard, matchesWordStart, plural, roundHalfUp } from "./text";
import {
  DEFAULT_MAX,
  type ComponentResult,
  type Criterion,
  type ScoringInput,
  type ScoringRun,
  type ScoringTurn,
} from "./types";

const TRAJECTORY_MAX = 5;
const EVOLUTION_MAX = 5;
const REPEAT_ABOVE = 0.9;
const RESTART_BELOW = 0.2;

const GENERATION_PHASES = new Set(["generating", "tests_passing"]);

type TurnOutcome = {
  turn: ScoringTurn;
  /** Window runs from this prompt until the next generation prompt, oldest first. */
  runs: ScoringRun[];
  /** The run with the most passed tests, the latest on ties. Null when no run followed. */
  best: ScoringRun | null;
};

function outcomes(input: ScoringInput): TurnOutcome[] {
  const turns = input.turns.filter((turn) => GENERATION_PHASES.has(turn.phase));
  const window = preInjectionRuns(input.runs);
  return turns.map((turn, index) => {
    const next = turns[index + 1];
    const runs = window.filter(
      (run) =>
        run.createdAt.getTime() >= turn.createdAt.getTime() &&
        (next === undefined || run.createdAt.getTime() < next.createdAt.getTime()),
    );
    let best: ScoringRun | null = null;
    for (const run of runs) {
      if (best === null || run.passedCount >= best.passedCount) best = run;
    }
    return { turn, runs, best };
  });
}

export type Trajectory = { points: number; description: string };

/** Classifies a pass-count sequence (one value per prompt that was followed by a run). */
export function classifyTrajectory(counts: number[]): Trajectory {
  const first = counts[0] ?? 0;
  const last = counts[counts.length - 1] ?? 0;
  let plateaus = 0;
  let regressions = 0;
  for (let index = 1; index < counts.length; index += 1) {
    const previous = counts[index - 1] as number;
    const current = counts[index] as number;
    if (current === previous) plateaus += 1;
    else if (current < previous) regressions += 1;
  }
  if (last > first) {
    if (regressions > 0) {
      return { points: 3, description: "Improved overall, with a regression along the way." };
    }
    if (plateaus > 0) {
      return { points: 4, description: `Improved overall, with ${plural(plateaus, "plateau")}.` };
    }
    return { points: 5, description: "Improved at every step." };
  }
  if (last < first) return { points: 0, description: "Declined overall." };
  return { points: 1, description: "Ended where it started." };
}

/** Feedback fragments a prompt may cite from a run: public failing names, hidden labels, error lines. */
function feedbackFragments(results: ExecutionResult[]): { names: string[]; labels: RegExp[]; errors: string[] } {
  const names: string[] = [];
  const labels: RegExp[] = [];
  const errors: string[] = [];
  let hiddenPosition = 0;
  for (const result of results) {
    if (result.visibility === "hidden") hiddenPosition += 1;
    if (result.passed) continue;
    if (result.visibility === "public") {
      names.push(result.name.toLowerCase());
    } else {
      labels.push(new RegExp(`hidden test\\s*#?${hiddenPosition}\\b`, "i"));
    }
    const line = result.stderr
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .reverse()
      .find((entry) => /^[A-Za-z_.]*(Error|Exception)\b/.test(entry));
    if (line && line.length >= 8 && !line.startsWith("Skipped:")) errors.push(line.toLowerCase());
  }
  return { names, labels, errors };
}

/** True when the prompt cites a failing test or an error line from the run that came before it. */
export function incorporatesFeedback(prompt: string, run: ScoringRun | null): boolean {
  if (run === null) return false;
  const lower = prompt.toLowerCase();
  const { names, labels, errors } = feedbackFragments(run.results);
  if (names.some((name) => lower.includes(name) || lower.includes(name.replace(/_/g, " ")))) {
    return true;
  }
  if (labels.some((label) => label.test(prompt))) return true;
  return errors.some((line) => {
    const message = line.includes(":") ? line.slice(line.indexOf(":") + 1).trim() : line;
    return lower.includes(line) || (message.length >= 10 && matchesWordStart(lower, message));
  });
}

function revisionWord(count: number): string {
  return count === 1 ? "revision" : "revisions";
}

/**
 * Prompt Improvement (10): trajectory 5 plus evolution 5 over the generation
 * phase. A first prompt that reaches every test passing scores the full 10.
 */
export function scorePromptImprovement(input: ScoringInput): ComponentResult {
  const key = "prompt_improvement" as const;
  const max = DEFAULT_MAX.prompt_improvement;
  const done = (criteria: Criterion[]): ComponentResult => ({
    key,
    score: criteria.reduce((sum, criterion) => sum + criterion.points, 0),
    max,
    criteria,
  });

  const list = outcomes(input);
  if (list.length === 0) {
    const evidence = "No generation-phase prompts were sent, so there is no refinement to measure. 0 prompts in the generation phase.";
    return done([
      { label: "Trajectory", points: 0, max: TRAJECTORY_MAX, evidence },
      { label: "Prompt evolution", points: 0, max: EVOLUTION_MAX, evidence },
    ]);
  }

  const first = list[0] as TurnOutcome;
  if (first.best && first.best.totalCount > 0 && first.best.passedCount === first.best.totalCount) {
    const evidence = `First prompt achieved ${first.best.passedCount}/${first.best.totalCount}; no refinement required.`;
    return done([
      { label: "Trajectory", points: TRAJECTORY_MAX, max: TRAJECTORY_MAX, evidence },
      {
        label: "Prompt evolution",
        points: EVOLUTION_MAX,
        max: EVOLUTION_MAX,
        evidence: `${evidence} ${plural(list.length, "generation prompt")} sent.`,
      },
    ]);
  }

  if (list.length === 1) {
    const reached = first.best
      ? `reached ${first.best.passedCount} of ${first.best.totalCount} tests`
      : "was never followed by a test run";
    return done([
      {
        label: "Trajectory",
        points: 0,
        max: TRAJECTORY_MAX,
        evidence: `Only 1 generation prompt was sent and it ${reached}; a trajectory needs at least 2 prompts.`,
      },
      {
        label: "Prompt evolution",
        points: 0,
        max: EVOLUTION_MAX,
        evidence: "Evolution compares a prompt with the one before it; with 1 prompt there are 0 revisions to compare.",
      },
    ]);
  }

  // Trajectory over the prompts that were followed by a run.
  const counts = list.filter((entry) => entry.best !== null).map((entry) => (entry.best as ScoringRun).passedCount);
  const total = bestRunByWeightedScore(preInjectionRuns(input.runs))?.totalCount ?? input.testCases.length;
  let trajectory: Criterion;
  if (counts.length < 2) {
    trajectory = {
      label: "Trajectory",
      points: 0,
      max: TRAJECTORY_MAX,
      evidence: `Only ${counts.length} of ${list.length} prompts were followed by a test run, so no pass-count trajectory exists.`,
    };
  } else {
    const classified = classifyTrajectory(counts);
    trajectory = {
      label: "Trajectory",
      points: classified.points,
      max: TRAJECTORY_MAX,
      evidence: `Pass count by turn: ${counts.join(" -> ")} (of ${total}). ${classified.description}`,
    };
  }

  // Evolution over consecutive generation prompts.
  const pairs = list.length - 1;
  let repeated = 0;
  let restarted = 0;
  let refinedWithFeedback = 0;
  let refinedWithoutFeedback = 0;
  for (let index = 1; index < list.length; index += 1) {
    const previous = list[index - 1] as TurnOutcome;
    const current = list[index] as TurnOutcome;
    const similarity = jaccard(previous.turn.prompt, current.turn.prompt);
    const lastRun = previous.runs[previous.runs.length - 1] ?? null;
    const cites = incorporatesFeedback(current.turn.prompt, lastRun);
    if (similarity > REPEAT_ABOVE) {
      repeated += 1;
    } else if (cites) {
      // Citing the last run's failures shows the prompt builds on it, however much it grew.
      refinedWithFeedback += 1;
    } else if (similarity < RESTART_BELOW) {
      restarted += 1;
    } else {
      refinedWithoutFeedback += 1;
    }
  }
  const evolutionPoints = Math.min(
    EVOLUTION_MAX,
    roundHalfUp((EVOLUTION_MAX * (refinedWithFeedback + 0.5 * refinedWithoutFeedback)) / pairs),
  );
  const parts = [
    `${refinedWithFeedback} of ${pairs} ${revisionWord(pairs)} incorporated failing-test feedback`,
  ];
  if (refinedWithoutFeedback > 0) {
    parts.push(`${refinedWithoutFeedback} ${revisionWord(refinedWithoutFeedback)} refined the prompt without citing a failing test`);
  }
  if (repeated > 0) {
    parts.push(`${repeated} ${revisionWord(repeated)} repeated the previous prompt`);
  }
  if (restarted > 0) {
    parts.push(`${restarted} ${revisionWord(restarted)} restarted with a different prompt`);
  }
  const evolution: Criterion = {
    label: "Prompt evolution",
    points: evolutionPoints,
    max: EVOLUTION_MAX,
    evidence: `${parts.join("; ")}.`,
  };

  return done([trajectory, evolution]);
}
