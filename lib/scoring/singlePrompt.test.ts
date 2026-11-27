import { describe, expect, it } from "vitest";
import { makeInput, PUBLIC_NAMES } from "./__fixtures__/build";
import { buildSinglePromptInput, scoreSinglePrompt } from "./singlePrompt";

const base = makeInput({ phase: "submitted", timeUsedSec: 1, turns: [], runs: [], events: [] });
const options = { challenge: base.challenge, testCases: base.testCases, language: "python" as const };

describe("buildSinglePromptInput and scoreSinglePrompt", () => {
  it("scores a generating-phase prompt on the four criteria", () => {
    const input = buildSinglePromptInput({
      ...options,
      phase: "generating",
      prompt: "Write run_lru in Python and return a list of the get results. Handle capacity 1 and eviction.",
    });
    const { evaluation, evidence } = scoreSinglePrompt(input);
    expect(evaluation.detail.debugging).toBe(false);
    expect(evaluation.specificity).toBe(5);
    expect(Object.keys(evidence)).toEqual(["specificity", "constraints", "examples", "conciseness"]);
  });

  it("treats public tests as failing for a debugging prompt", () => {
    const name = PUBLIC_NAMES[0] ?? "";
    const input = buildSinglePromptInput({
      ...options,
      phase: "debugging",
      prompt: `${name.replace(/_/g, " ")} fails`,
      snapshotCode: "def run_lru(capacity, ops):\n    return []\n",
    });
    const { evaluation } = scoreSinglePrompt(input);
    expect(evaluation.detail.debugging).toBe(true);
    expect(evaluation.detail.namedFailingTest).toBe(true);
  });
});
