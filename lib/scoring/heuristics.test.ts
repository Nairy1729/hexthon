import { describe, expect, it } from "vitest";
import {
  HIDDEN_NAMES,
  makeInput,
  makeRun,
  makeTurn,
  PUBLIC_NAMES,
  RECENCY_TEMPLATE,
  STATEMENT,
} from "./__fixtures__/build";
import {
  deriveChallengeTerms,
  edgeCasesSection,
  evaluatePrompts,
  heuristicEvidence,
} from "./heuristics";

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

const GOOD =
  'Write run_lru(capacity, ops) in Python. Return a list of the get results in order, with -1 for a missing key. Edge cases: capacity 1 and eviction of the least recently used key. Example: capacity 2, [["put",1,1],["get",1]] -> [1]. basic_put_get must pass.';

describe("edge cases section", () => {
  it("reads the bullets under the Edge cases heading only", () => {
    const section = edgeCasesSection(STATEMENT);
    expect(section).toContain("never stored");
    expect(section).not.toContain("Overview");
    expect(edgeCasesSection("# Title\n\nNo such section.")).toBe("");
  });

  it("derives stems from the statement and drops those a shared term covers", () => {
    const terms = deriveChallengeTerms(STATEMENT);
    const stems = terms.map((term) => term.stem);
    expect(stems).toContain("recen");
    expect(stems).toContain("refre");
    // "capacity" and "evicted" are covered by the shared list.
    expect(stems).not.toContain("capac");
    expect(stems).not.toContain("evict");
    expect(deriveChallengeTerms("# T\n\nNothing here.")).toEqual([]);
  });
});

describe("evaluatePrompts", () => {
  it("gives a precise prompt full marks on specificity and examples", () => {
    const { prompts, averages } = evaluatePrompts(inputWith([GOOD]));
    expect(prompts).toHaveLength(1);
    const [only] = prompts;
    expect(only?.specificity).toBe(5);
    expect(only?.examples).toBe(5);
    expect(only?.constraints).toBeGreaterThanOrEqual(3);
    expect(only?.conciseness).toBe(5);
    expect(averages.specificity).toBe(5);
  });

  it("scores specificity by what the prompt names", () => {
    const score = (prompt: string) => evaluatePrompts(inputWith([prompt])).prompts[0]?.specificity;
    expect(score("make a cache")).toBe(0);
    expect(score("use run_lru please")).toBe(2);
    expect(score("do it in python")).toBe(1);
    expect(score("it should return the values")).toBe(2);
    expect(score("run_lru in python returns a list")).toBe(5);
    // The other language's entry name counts too.
    expect(score("call runLru")).toBe(2);
  });

  it("maps distinct edge-case terms to 0, 2, 3, 4, 5", () => {
    const score = (prompt: string) => evaluatePrompts(inputWith([prompt])).prompts[0]?.constraints;
    expect(score("write a cache")).toBe(0);
    expect(score("handle empty input")).toBe(2);
    expect(score("handle empty input and negative values")).toBe(3);
    expect(score("handle empty, negative, and duplicate values")).toBe(4);
    expect(score("handle empty, negative, duplicate, and malformed values")).toBe(5);
    // Word-start matching: "background" is not "round".
    expect(score("a background job")).toBe(0);
    expect(score("rounding is needed")).toBe(2);
  });

  it("counts a public test name and an example separately", () => {
    const score = (prompt: string) => evaluatePrompts(inputWith([prompt])).prompts[0]?.examples;
    expect(score("it must pass eviction_order")).toBe(3);
    expect(score("it must pass eviction order")).toBe(3);
    expect(score("get(1) -> 1")).toBe(2);
    expect(score("the expected output is one")).toBe(2);
    expect(score("input [1, 2] gives a list")).toBe(2);
    expect(score("eviction_order with [[1, 2]] -> [1]")).toBe(5);
    expect(score("a hidden thing")).toBe(0);
  });

  it("bands conciseness by token length", () => {
    const score = (prompt: string) => evaluatePrompts(inputWith([prompt])).prompts[0]?.conciseness;
    expect(score("short")).toBe(2);
    expect(score(GOOD)).toBe(5);
    const long = Array.from({ length: 150 }, (_, index) => `word${index} extra${index}`).join(" ");
    expect(score(long)).toBe(3);
    const huge = Array.from({ length: 700 }, (_, index) => `word${index} extra${index}`).join(" ");
    expect(score(huge)).toBe(1);
  });

  it("subtracts 2 for a pasted statement and 2 for an exact repeat, with a floor of 0", () => {
    const { prompts } = evaluatePrompts(inputWith([GOOD, GOOD, STATEMENT, STATEMENT]));
    expect(prompts[0]?.conciseness).toBe(5);
    expect(prompts[1]?.conciseness).toBe(3);
    expect(prompts[1]?.detail.repeatOf).toBe(1);
    expect(prompts[2]?.detail.pastedStatement).toBe(true);
    expect(prompts[2]?.conciseness).toBe(1);
    expect(prompts[3]?.conciseness).toBe(0);
  });

  it("gives pasted statement text no credit for specificity, constraints, or examples", () => {
    const { prompts } = evaluatePrompts(inputWith([STATEMENT]));
    const [only] = prompts;
    expect(only?.detail.pastedStatement).toBe(true);
    expect(only?.specificity).toBe(0);
    expect(only?.constraints).toBe(0);
    expect(only?.examples).toBe(0);
    // A paste plus the candidate's own sentence earns credit only for that sentence.
    const mixed = evaluatePrompts(inputWith([`${STATEMENT}\nUse run_lru in python and return a list.`]));
    expect(mixed.prompts[0]?.specificity).toBe(5);
    expect(mixed.prompts[0]?.constraints).toBe(0);
  });

  it("reports zero averages for no prompts", () => {
    const { prompts, averages } = evaluatePrompts(inputWith([]));
    expect(prompts).toEqual([]);
    expect(averages).toEqual({ specificity: 0, constraints: 0, examples: 0, conciseness: 0 });
  });
});

describe("heuristicEvidence", () => {
  it("states the average, the count, and which prompts qualified", () => {
    const evidence = heuristicEvidence(
      evaluatePrompts(inputWith(["make a cache", "write run_lru and return a list in python", GOOD])),
    );
    expect(evidence.specificity).toMatch(/^Average 3\.\d\/5 across 3 prompts\./);
    expect(evidence.specificity).toContain("Named run_lru in prompts 2-3");
    expect(evidence.constraints).toContain("distinct");
    expect(evidence.examples).toContain("Referenced a public test by name in prompt 3");
    expect(evidence.conciseness).toContain("tokens");
    for (const text of Object.values(evidence)) expect(text).toMatch(/\d/);
  });
});

describe("debugging-phase specificity", () => {
  const code = "def run_lru(capacity, ops):\n    cache = OrderedDict()\n    if len(cache) >= capacity:\n        cache.popitem(last=False)\n    return results\n";
  const failingPublic = PUBLIC_NAMES[1] ?? "";

  function debugInput(prompt: string, template: typeof RECENCY_TEMPLATE | null = RECENCY_TEMPLATE) {
    return makeInput({
      phase: "submitted",
      timeUsedSec: 300,
      turns: [makeTurn({ index: 0, sec: 100, phase: "debugging", prompt })],
      runs: [
        makeRun({
          runNumber: 1,
          sec: 60,
          phase: "bug_injected",
          baseline: true,
          failing: [failingPublic],
          code,
        }),
      ],
      events: [],
      template,
    });
  }
  const specificityOf = (prompt: string, template: typeof RECENCY_TEMPLATE | null = RECENCY_TEMPLATE) =>
    evaluatePrompts(debugInput(prompt, template)).prompts[0];

  it("does not award the entry-function or return-shape points", () => {
    const first = specificityOf("Please fix it and give back the list in Python.", null);
    expect(first?.specificity).toBe(0);
    expect(first?.detail.debugging).toBe(true);
  });

  it("awards +3 for naming a failing public test", () => {
    const prompt = `The ${failingPublic.replace(/_/g, " ")} test fails for me.`;
    const first = specificityOf(prompt, null);
    expect(first?.detail.namedFailingTest).toBe(true);
    expect(first?.specificity).toBe(3);
  });

  it("awards +3 for quoting a line of the current code", () => {
    const first = specificityOf("Is `cache.popitem(last=False)` evicting the wrong one?", null);
    expect(first?.detail.quotedCode).toBe(true);
    // A quoted line also names code identifiers, so the suspected area counts too.
    expect(first?.detail.namedArea).toBe(true);
    expect(first?.specificity).toBe(5);
  });

  it("does not credit naming a failing test that is not public or not failing", () => {
    expect(specificityOf(`Why does ${HIDDEN_NAMES[0] ?? "hidden_x"} fail?`, null)?.specificity).toBe(0);
    expect(specificityOf(`Why does ${PUBLIC_NAMES[0] ?? "p"} fail?`, null)?.detail.namedFailingTest).toBe(false);
  });

  it("awards +2 for a localization keyword", () => {
    const first = specificityOf("I think the recency handling is off.");
    expect(first?.detail.namedArea).toBe(true);
    expect(first?.specificity).toBe(2);
  });

  it("awards +2 for a function or variable name present in the code", () => {
    const first = specificityOf("Look at how cache is updated near the capacity check.", null);
    expect(first?.detail.namedArea).toBe(true);
    expect(first?.specificity).toBe(2);
  });

  it("does not count language keywords as the suspected area", () => {
    expect(specificityOf("Something with return and results is wrong here", null)?.detail.namedArea).toBe(
      true,
    ); // "results" is a variable in the code
    expect(specificityOf("Something with return is wrong here", null)?.detail.namedArea).toBe(false);
  });

  it("adds up to 5 and keeps generating-phase scoring unchanged", () => {
    const prompt = `The ${failingPublic.replace(/_/g, " ")} test fails and I think recency is off.`;
    expect(specificityOf(prompt)?.specificity).toBe(5);
    const generating = evaluatePrompts(inputWith([GOOD])).prompts[0];
    expect(generating?.specificity).toBe(5);
    expect(generating?.detail.debugging).toBe(false);
  });

  it("describes both phases in the evidence without naming the keyword", () => {
    const evidence = heuristicEvidence(evaluatePrompts(debugInput("I think the recency handling is off.")));
    expect(evidence.specificity).toContain("Debugging: named a failing public test or quoted a line of the code in no prompt");
    expect(evidence.specificity).toContain("named the suspected area in the only prompt");
    expect(evidence.specificity).not.toContain("recency");
  });
});
