import { describe, expect, it } from "vitest";
import { makeInput, makeTurn, STATEMENT } from "./__fixtures__/build";
import { heuristicGrader } from "./grader";
import { scorePromptQuality } from "./promptQuality";
import type { GraderResult } from "./types";

const GOOD =
  'Write run_lru(capacity, ops) in Python. Return a list of the get results in order, with -1 for a missing key. Edge cases: capacity 1 and eviction of the least recently used key. Example: capacity 2, [["put",1,1],["get",1]] -> [1]. basic_put_get must pass.';

function inputWith(prompts: string[]) {
  return makeInput({
    phase: "submitted",
    timeUsedSec: 100,
    turns: prompts.map((prompt, index) =>
      makeTurn({ index, sec: 10 + index * 20, phase: "generating", prompt }),
    ),
    runs: [],
    events: [],
  });
}

function llm(scores: [number, number, number, number]): GraderResult {
  return {
    mode: "llm",
    scores: {
      clarity: scores[0],
      completeness: scores[1],
      actionability: scores[2],
      contextEfficiency: scores[3],
    },
    rationale: {
      clarity: "Prompt 1 names run_lru and the output. (4/5 across 1 prompt)",
      completeness: "Prompt 1 covers capacity 1. (3/5 across 1 prompt)",
      actionability: "Prompt 1 cites basic_put_get. (5/5 across 1 prompt)",
      contextEfficiency: "Prompt 1 is 70 tokens. (2/5 across 1 prompt)",
    },
    usage: null,
  };
}

describe("scorePromptQuality", () => {
  it("scores 0 with the spec evidence when no prompt was sent", () => {
    const input = inputWith([]);
    const component = scorePromptQuality(input, heuristicGrader(input));
    expect(component.score).toBe(0);
    expect(component.max).toBe(40);
    expect(component.criteria).toHaveLength(1);
    expect(component.criteria[0]?.max).toBe(40);
    expect(component.criteria[0]?.evidence).toContain("No prompts sent; solution written manually.");
  });

  it("has four heuristic and four rubric criteria that add up to 40", () => {
    const input = inputWith([GOOD]);
    const component = scorePromptQuality(input, llm([4, 3, 5, 2]));
    expect(component.criteria.map((criterion) => criterion.label)).toEqual([
      "Specificity",
      "Constraints and edge cases",
      "Examples and test references",
      "Conciseness",
      "Rubric: Clarity",
      "Rubric: Completeness",
      "Rubric: Actionability",
      "Rubric: Context efficiency",
    ]);
    expect(component.criteria.reduce((sum, criterion) => sum + criterion.max, 0)).toBe(40);
    // The rubric half carries the model's scores and rationale unchanged.
    expect(component.criteria.slice(4).map((criterion) => criterion.points)).toEqual([4, 3, 5, 2]);
    expect(component.criteria[4]?.evidence).toBe("Prompt 1 names run_lru and the output. (4/5 across 1 prompt)");
    expect(component.score).toBe(component.criteria.reduce((sum, criterion) => sum + criterion.points, 0));
  });

  it("rounds each heuristic criterion half up before summing", () => {
    // Specificity 5 and 0 average 2.5 -> 3.
    const input = inputWith([GOOD, "cache"]);
    const component = scorePromptQuality(input, heuristicGrader(input));
    expect(component.criteria[0]?.evidence).toContain("Average 2.5/5");
    expect(component.criteria[0]?.points).toBe(3);
  });

  it("maps the heuristic criteria onto the fallback rubric half", () => {
    const input = inputWith([GOOD, "cache"]);
    const component = scorePromptQuality(input, heuristicGrader(input));
    const heuristic = component.criteria.slice(0, 4).map((criterion) => criterion.points);
    const rubric = component.criteria.slice(4).map((criterion) => criterion.points);
    expect(rubric).toEqual(heuristic);
    for (const criterion of component.criteria.slice(4)) {
      expect(criterion.evidence.startsWith("Heuristic grader: ")).toBe(true);
    }
  });

  it("gives a pasted statement a score of 0 on the content criteria", () => {
    const input = inputWith([STATEMENT]);
    const component = scorePromptQuality(input, heuristicGrader(input));
    expect(component.score).toBeLessThanOrEqual(2);
  });
});
