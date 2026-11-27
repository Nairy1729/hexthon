import { describe, expect, it } from "vitest";
import { buildSystemPrompt, getEntrySignature, toStreamTextInput } from "./prompts";

const fence = "```";
const statementMd = [
  "# Merge intervals",
  "",
  "## Function signature",
  "",
  "Python:",
  "",
  `${fence}python`,
  "def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:",
  fence,
  "",
  "JavaScript:",
  "",
  `${fence}javascript`,
  "function mergeIntervals(intervals)",
  fence,
  "",
  "## Input",
  "",
  "Pairs.",
].join("\n");

const challenge = {
  title: "Merge intervals",
  statementMd,
  functionSignature: {
    python: "merge_intervals",
    javascript: "mergeIntervals",
  },
};

describe("getEntrySignature", () => {
  it("reads the signature for the language from the statement", () => {
    expect(getEntrySignature(statementMd, "python", "merge_intervals")).toBe(
      "def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:",
    );
    expect(getEntrySignature(statementMd, "javascript", "mergeIntervals")).toBe(
      "function mergeIntervals(intervals)",
    );
  });

  it("falls back to the entry name", () => {
    expect(getEntrySignature("no section", "python", "solve")).toBe("solve(...)");
  });
});

describe("buildSystemPrompt", () => {
  it("states the contract, entry name, signature, and statement", () => {
    const prompt = buildSystemPrompt(challenge, "python");
    expect(prompt).toContain("at most 3 sentences");
    expect(prompt).toContain("exactly one fenced code block in python");
    expect(prompt).toContain("`merge_intervals`");
    expect(prompt).toContain("def merge_intervals(intervals");
    expect(prompt).toContain("No main guard, no prints, no extra files");
    expect(prompt).toContain("## Input");
  });

  it("is byte-identical across calls and holds nothing dynamic", () => {
    const first = buildSystemPrompt(challenge, "javascript");
    expect(buildSystemPrompt(challenge, "javascript")).toBe(first);
    expect(first).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(first).not.toMatch(/defect was introduced/i);
  });
});

describe("toStreamTextInput", () => {
  it("splits the system prompt out for the AI SDK", () => {
    const input = toStreamTextInput([
      { role: "system", content: "SYSTEM" },
      { role: "user", content: "hi" },
    ]);
    expect(input.instructions).toBe("SYSTEM");
    expect(input.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("marks the system message for Anthropic prefix caching when asked", () => {
    const input = toStreamTextInput([
      { role: "system", content: "SYSTEM", cache: true },
      { role: "user", content: "hi" },
    ]);
    expect(input.instructions).toEqual({
      role: "system",
      content: "SYSTEM",
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    });
  });
});
