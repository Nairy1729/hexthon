import { describe, expect, it } from "vitest";
import { logStatusAggregation } from "@/lib/db/seed/log-status-aggregation";
import { lruCache } from "@/lib/db/seed/lru-cache";
import { mergeIntervals } from "@/lib/db/seed/merge-intervals";
import type { SeedChallenge } from "@/lib/db/seed/types";
import { CHALLENGE_QUESTIONS, buildClarifyQuestions, type ClarifyContext } from "./clarify-templates";
import { clarifyQuestions, deriveParameterNames, deriveReturnShapeKeys, type GateChallenge } from "./gate";

const SEEDS: SeedChallenge[] = [lruCache, logStatusAggregation, mergeIntervals];
const INTERROGATIVE = /^(What|Which|How|When|Where|Why|Does|Do|Is|Can) /;
const DEBUG_FAILING = /^Which behaviour (does `[^`]+`|do `[^`]+` and `[^`]+`) expect, and what does your code return instead\?$/;

function publicNames(seed: SeedChallenge): string[] {
  return seed.testCases.filter((test) => test.visibility === "public").map((test) => test.name);
}

function hiddenNames(seed: SeedChallenge): string[] {
  return seed.testCases.filter((test) => test.visibility === "hidden").map((test) => test.name);
}

function gateFor(seed: SeedChallenge, phase: "generating" | "debugging", failing: string[] = [], slug = seed.slug): GateChallenge {
  return {
    slug,
    debugging: phase === "debugging",
    title: seed.title,
    statement: seed.statementMd,
    functionNames: [seed.functionSignature.python, seed.functionSignature.javascript],
    publicTestNames: publicNames(seed),
    failingTestNames: failing,
    language: "python",
  };
}

/** The only names a question may put in backticks. */
function allowedEntities(seed: SeedChallenge): Set<string> {
  return new Set([
    seed.functionSignature.python,
    seed.functionSignature.javascript,
    ...deriveParameterNames(seed.statementMd),
    ...deriveReturnShapeKeys(seed.statementMd),
    ...publicNames(seed),
  ]);
}

function expectGrammatical(question: string): void {
  expect(question).toMatch(INTERROGATIVE);
  expect(question.endsWith("?")).toBe(true);
  expect(question.indexOf("?")).toBe(question.length - 1);
  expect(question).not.toMatch(/\s{2,}|\n/);
  expect((question.match(/`/g) ?? []).length % 2).toBe(0);
  expect(question).not.toMatch(/\b(recent|undefined|null|NaN)\b/i);
}

describe("clarify templates", () => {
  for (const seed of SEEDS) {
    describe(seed.slug, () => {
      it("asks input, output and edge questions while generating", () => {
        const questions = clarifyQuestions(gateFor(seed, "generating"));
        const set = CHALLENGE_QUESTIONS[seed.slug];
        expect(set).toBeDefined();
        expect(questions).toEqual([
          set?.input(seed.functionSignature.python),
          set?.output(seed.functionSignature.python),
          set?.edge(seed.functionSignature.python),
        ]);
        for (const question of questions) expectGrammatical(question);
      });

      it("asks about failing public tests and the suspect while debugging", () => {
        const failingPublic = publicNames(seed).slice(0, 2);
        const questions = clarifyQuestions(gateFor(seed, "debugging", failingPublic));
        expect(questions).toHaveLength(2);
        expect(questions[0]).toMatch(DEBUG_FAILING);
        for (const name of failingPublic) expect(questions[0]).toContain(`\`${name}\``);
        expect(questions[1]).toBe(
          `Which part of \`${seed.functionSignature.python}\` do you suspect, and what input shows the wrong output?`,
        );
        for (const question of questions) expectGrammatical(question);
      });

      it("never names a failing hidden test, and still asks when only hidden tests fail", () => {
        const questions = clarifyQuestions(gateFor(seed, "debugging", hiddenNames(seed)));
        expect(questions).toHaveLength(2);
        for (const question of questions) {
          expectGrammatical(question);
          for (const name of hiddenNames(seed)) expect(question).not.toContain(name);
        }
        expect(questions[0]).toBe("Which results changed since your last run, and what did your code return for them?");
      });

      it("uses only the function name, parameters, return keys and public test names as entities", () => {
        const allowed = allowedEntities(seed);
        const all = [
          ...clarifyQuestions(gateFor(seed, "generating")),
          ...clarifyQuestions(gateFor(seed, "debugging", publicNames(seed).slice(0, 2))),
          ...clarifyQuestions(gateFor(seed, "debugging", [])),
          ...clarifyQuestions(gateFor(seed, "generating", [], "unknown-challenge")),
        ];
        for (const question of all) {
          for (const match of question.matchAll(/`([^`]+)`/g)) {
            expect(allowed.has(match[1] ?? "")).toBe(true);
          }
        }
      });

      it("falls back to generic questions for an unknown slug", () => {
        const questions = clarifyQuestions(gateFor(seed, "generating", [], "unknown-challenge"));
        expect(questions).toHaveLength(3);
        for (const question of questions) expectGrammatical(question);
        expect(questions[2]).toBe("What should happen for an empty input?");
      });
    });
  }

  it("never offers recent as a standalone entity, even from the LRU statement prose", () => {
    const questions = [
      ...clarifyQuestions(gateFor(lruCache, "generating")),
      ...clarifyQuestions(gateFor(lruCache, "generating", [], "unknown-challenge")),
      ...clarifyQuestions(gateFor(lruCache, "debugging", [])),
    ];
    for (const question of questions) {
      expect(question).not.toMatch(/\brecent\b/i);
      expect(question).not.toContain("`recent`");
    }
  });

  it("reads return keys only from the object literal in the Output section", () => {
    expect(deriveReturnShapeKeys(logStatusAggregation.statementMd)).toEqual(["count", "avgLatencyMs"]);
    expect(deriveReturnShapeKeys(lruCache.statementMd)).toEqual([]);
    expect(deriveReturnShapeKeys(mergeIntervals.statementMd)).toEqual([]);
  });

  it("joins one, two and three names grammatically in the generic set", () => {
    const base: Omit<ClarifyContext, "parameterNames"> = {
      phase: "generating",
      functionName: "f",
      returnKeys: [],
      publicFailingTestNames: [],
    };
    expect(buildClarifyQuestions({ ...base, parameterNames: ["a"] })[0]).toBe("What is the shape of `a` on the way in?");
    expect(buildClarifyQuestions({ ...base, parameterNames: ["a", "b"] })[0]).toBe("What is the shape of `a` and `b` on the way in?");
    expect(buildClarifyQuestions({ ...base, parameterNames: ["a", "b", "c"] })[0]).toBe("What is the shape of `a`, `b` and `c` on the way in?");
    expect(buildClarifyQuestions({ ...base, parameterNames: [] })[0]).toBe("What is the input format?");
    expect(buildClarifyQuestions({ ...base, parameterNames: [], returnKeys: ["x", "y"] })[1]).toBe("What should `f` return, including `x` and `y`?");
  });
});
