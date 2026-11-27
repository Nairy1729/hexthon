import { describe, expect, it, vi } from "vitest";
import type { LanguageModel } from "ai";
import { HIDDEN_NAMES, makeInput, makeRun, makeTurn, STATEMENT } from "./__fixtures__/build";
import {
  buildGradingRequest,
  FALLBACK_MAPPING,
  gradePrompts,
  gradeSchema,
  GRADER_TIMEOUT_MS,
  heuristicGrader,
  type GenerateGrade,
} from "./grader";
import { evaluatePrompts } from "./heuristics";
import { roundHalfUp } from "./text";

const generateObject = vi.hoisted(() => vi.fn());
vi.mock("ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("ai")>();
  return { ...original, generateObject };
});

const PROMPT =
  'Write run_lru(capacity, ops) in Python and return the list of get results in order. Edge cases: capacity 1, eviction. basic_put_get -> [1].';

function input(prompts: string[] = [PROMPT, "now get must refresh recency in run_lru and evict least recently used"]) {
  return makeInput({
    phase: "submitted",
    timeUsedSec: 100,
    turns: prompts.map((prompt, index) =>
      makeTurn({ index, sec: 10 + index * 40, phase: "generating", prompt }),
    ),
    runs: [
      makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["capacity_one", "eviction_order"] }),
      makeRun({ runNumber: 2, sec: 70, phase: "generating" }),
    ],
    events: [],
  });
}

const model = "test-model" as unknown as LanguageModel;
const ok = { model, provider: "openai", modelId: "gpt-4o-mini" };

const validObject = {
  clarity: { score: 4, rationale: "Prompt 1 names run_lru and the output shape." },
  completeness: { score: 3, rationale: "Prompt 2 adds recency but skips capacity 1." },
  actionability: { score: 5, rationale: "Prompt 1 cites basic_put_get with an example." },
  contextEfficiency: { score: 2, rationale: "Both prompts total 90 tokens with some repetition." },
};

function stub(object: unknown): GenerateGrade {
  return async () => ({ object: object as never, inputTokens: 1200, outputTokens: 180 });
}

describe("heuristicGrader", () => {
  it("maps specificity, constraints, examples, conciseness onto the four dimensions", () => {
    const data = input();
    const evaluation = evaluatePrompts(data);
    const result = heuristicGrader(data);
    expect(result.mode).toBe("heuristic_fallback");
    expect(result.usage).toBeNull();
    expect(FALLBACK_MAPPING).toEqual({
      clarity: "specificity",
      completeness: "constraints",
      actionability: "examples",
      contextEfficiency: "conciseness",
    });
    expect(result.scores.clarity).toBe(roundHalfUp(evaluation.averages.specificity));
    expect(result.scores.completeness).toBe(roundHalfUp(evaluation.averages.constraints));
    expect(result.scores.actionability).toBe(roundHalfUp(evaluation.averages.examples));
    expect(result.scores.contextEfficiency).toBe(roundHalfUp(evaluation.averages.conciseness));
    for (const text of Object.values(result.rationale)) {
      expect(text.startsWith("Heuristic grader: ")).toBe(true);
    }
  });

  it("is deterministic", () => {
    expect(heuristicGrader(input())).toEqual(heuristicGrader(input()));
  });
});

describe("gradePrompts fallbacks", () => {
  it("falls back for the mock provider without calling the model", async () => {
    const generate = vi.fn();
    const result = await gradePrompts(input(), { providerName: () => "mock", generate });
    expect(result.mode).toBe("heuristic_fallback");
    expect(result.fallbackReason).toBe("mock provider");
    expect(generate).not.toHaveBeenCalled();
  });

  it("falls back when the key is missing", async () => {
    const result = await gradePrompts(input(), {
      providerName: () => "openai",
      resolveModel: () => {
        throw new Error("OPENAI_API_KEY is not set.");
      },
    });
    expect(result.mode).toBe("heuristic_fallback");
    expect(result.fallbackReason).toContain("OPENAI_API_KEY");
  });

  it("falls back when the call throws", async () => {
    const result = await gradePrompts(input(), {
      providerName: () => "openai",
      resolveModel: () => ok,
      generate: async () => {
        throw new Error("503 from provider");
      },
    });
    expect(result.mode).toBe("heuristic_fallback");
    expect(result.fallbackReason).toBe("503 from provider");
    expect(result.usage).toBeNull();
  });

  it("falls back when the call exceeds the timeout, and aborts it", async () => {
    let signal: AbortSignal | undefined;
    const result = await gradePrompts(input(), {
      providerName: () => "openai",
      resolveModel: () => ok,
      timeoutMs: 25,
      generate: (args) => {
        signal = args.signal;
        return new Promise(() => undefined);
      },
    });
    expect(GRADER_TIMEOUT_MS).toBe(20_000);
    expect(result.mode).toBe("heuristic_fallback");
    expect(result.fallbackReason).toContain("exceeded 25 ms");
    expect(signal?.aborted).toBe(true);
  });

  it("falls back when the model returns an out-of-range score or an extra key", async () => {
    const tooHigh = { ...validObject, clarity: { score: 7, rationale: "Perfect." } };
    const extra = { ...validObject, bonus: { score: 1, rationale: "x" } };
    for (const object of [tooHigh, extra]) {
      const result = await gradePrompts(input(), {
        providerName: () => "openai",
        resolveModel: () => ok,
        generate: stub(object),
      });
      expect(result.mode).toBe("heuristic_fallback");
    }
    expect(gradeSchema.safeParse(validObject).success).toBe(true);
  });
});

describe("gradePrompts with a model", () => {
  it("returns the model scores, rationale with counts, and token usage", async () => {
    const result = await gradePrompts(input(), {
      providerName: () => "openai",
      resolveModel: () => ok,
      generate: stub(validObject),
    });
    expect(result.mode).toBe("llm");
    expect(result.fallbackReason).toBeUndefined();
    expect(result.scores).toEqual({ clarity: 4, completeness: 3, actionability: 5, contextEfficiency: 2 });
    expect(result.rationale.clarity).toBe(
      "Prompt 1 names run_lru and the output shape. (4/5 across 2 prompts)",
    );
    expect(result.usage).toMatchObject({
      provider: "openai",
      model: "gpt-4o-mini",
      promptTokens: 1200,
      completionTokens: 180,
    });
    expect(result.usage?.costUsd).toBeCloseTo((1200 * 0.15 + 180 * 0.6) / 1_000_000, 10);
  });

  it("calls generateObject at temperature 0 with the strict schema and an abort signal", async () => {
    generateObject.mockResolvedValueOnce({
      object: validObject,
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const result = await gradePrompts(input(), {
      providerName: () => "openai",
      resolveModel: () => ok,
    });
    expect(result.mode).toBe("llm");
    expect(generateObject).toHaveBeenCalledTimes(1);
    const args = generateObject.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(args.temperature).toBe(0);
    expect(args.schema).toBe(gradeSchema);
    expect(args.abortSignal).toBeInstanceOf(AbortSignal);
    expect(String(args.system)).toContain("Clarity");
  });

  it("does not call a model when there are no prompts, and labels the mode by availability", async () => {
    const generate = vi.fn();
    const empty = input([]);
    const live = await gradePrompts(empty, {
      providerName: () => "openai",
      resolveModel: () => ok,
      generate,
    });
    expect(live.mode).toBe("llm");
    expect(Object.values(live.scores)).toEqual([0, 0, 0, 0]);
    const mock = await gradePrompts(empty, { providerName: () => "mock", generate });
    expect(mock.mode).toBe("heuristic_fallback");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("buildGradingRequest", () => {
  it("carries the statement, the ordered prompts, and pass counts, and no hidden test name", () => {
    const { system, prompt } = buildGradingRequest(input());
    expect(system).toContain(STATEMENT.slice(0, 40));
    expect(system).toContain("Clarity");
    expect(system).toContain("Context efficiency");
    expect(prompt.indexOf("Prompt 1")).toBeLessThan(prompt.indexOf("Prompt 2"));
    expect(prompt).toContain("best run after it passed 6 of 8 tests");
    expect(prompt).toContain("best run after it passed 8 of 8 tests");
    for (const name of HIDDEN_NAMES) {
      expect(system).not.toContain(name);
      expect(prompt).not.toContain(name);
    }
    expect(prompt).not.toContain("capacity_one");
  });
});
