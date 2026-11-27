import { describe, expect, it, vi } from "vitest";
import { makeTurns } from "../__fixtures__/context";
import {
  buildSummaryRequest,
  generateSummary,
  SUMMARY_MAX_OUTPUT_TOKENS,
  SUMMARY_TIMEOUT_MS,
  type GenerateSummaryObject,
} from "./generate";

const turns = makeTurns(5);
const model = { model: {} as never, provider: "openai", modelId: "gpt-4o-mini" };
const now = () => new Date("2026-11-27T10:00:00Z");

const good: GenerateSummaryObject = async () => ({
  object: {
    goal: "Implement an LRU cache",
    decisions: ["Tracks recency with an ordered list"],
    openFailures: ["evicts the oldest key"],
    constraints: ["capacity of 1"],
  },
  inputTokens: 400,
  outputTokens: 90,
});

describe("generateSummary", () => {
  it("is always extractive in mock mode and records no usage", async () => {
    const generate = vi.fn();
    const result = await generateSummary(turns, 2, {
      providerName: () => "mock",
      generate,
      now,
    });
    expect(generate).not.toHaveBeenCalled();
    expect(result.summary.source).toBe("extractive");
    expect(result.summary.upToTurnIndex).toBe(2);
    expect(result.usage).toBeNull();
  });

  it("uses the model result and reports its usage and cost", async () => {
    const result = await generateSummary(turns, 2, {
      providerName: () => "openai",
      resolveModel: () => model,
      generate: good,
      now,
    });
    expect(result.summary.source).toBe("llm");
    expect(result.summary.goal).toBe("Implement an LRU cache");
    expect(result.summary.upToTurnIndex).toBe(2);
    expect(result.summary.tokens).toBeGreaterThan(0);
    expect(result.usage).toMatchObject({ provider: "openai", promptTokens: 400, completionTokens: 90 });
    expect(result.usage?.costUsd).toBeGreaterThan(0);
  });

  it("falls back to the extractive summary when the key is missing", async () => {
    const result = await generateSummary(turns, 2, {
      providerName: () => "openai",
      resolveModel: () => {
        throw new Error("OPENAI_API_KEY is not set");
      },
      now,
    });
    expect(result.summary.source).toBe("extractive");
    expect(result.fallbackReason).toBe("OPENAI_API_KEY is not set");
  });

  it("falls back when the model output breaks the strict schema", async () => {
    const result = await generateSummary(turns, 2, {
      providerName: () => "openai",
      resolveModel: () => model,
      generate: async () => ({
        object: { goal: "x", decisions: [], openFailures: [], constraints: [], extra: 1 } as never,
        inputTokens: 1,
        outputTokens: 1,
      }),
      now,
    });
    expect(result.summary.source).toBe("extractive");
    expect(result.usage).toBeNull();
  });

  it("falls back and aborts when the call exceeds the timeout", async () => {
    let aborted = false;
    const result = await generateSummary(turns, 2, {
      providerName: () => "openai",
      resolveModel: () => model,
      timeoutMs: 20,
      generate: ({ signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
      now,
    });
    expect(aborted).toBe(true);
    expect(result.summary.source).toBe("extractive");
    expect(result.fallbackReason).toContain("20 ms");
  });

  it("uses an 8 s timeout and 300 output tokens", () => {
    expect(SUMMARY_TIMEOUT_MS).toBe(8_000);
    expect(SUMMARY_MAX_OUTPUT_TOKENS).toBe(300);
  });
});

describe("buildSummaryRequest", () => {
  it("lists only the older turns with pass counts and without code", () => {
    const text = buildSummaryRequest(turns, 1);
    expect(text).toContain("Turn 0");
    expect(text).toContain("Turn 1");
    expect(text).not.toContain("Turn 2");
    expect(text).toContain("Run after this turn: 3/8 passed.");
    expect(text).toContain("Failing public tests: evicts the oldest key.");
    expect(text).not.toContain("value_10");
  });
});
