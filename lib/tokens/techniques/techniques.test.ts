import { describe, expect, it } from "vitest";
import { buildNaiveDraft } from "../context/build";
import { CODE_ELISION_NOTE, EXPLANATION_LIMIT } from "../context/format";
import { CODE_60, makeCode, makeInput, makeTurns } from "../__fixtures__/context";
import { ALL_TECHNIQUES_ON } from "../flags";
import { extractiveSummary } from "../summary/extractive";
import type { ContextDraft, TechniqueEnv } from "../types";
import { apply as applyElision } from "./code_elision";
import { apply as applyDiff, diffCode } from "./diff_context";
import {
  apply as applySummary,
  needsFreshSummary,
  reusableSummary,
  summaryTarget,
} from "./rolling_summary";
import { apply as applyPrefix, findUnstableContent } from "./stable_prefix";

function draftAndEnv(overrides: Partial<TechniqueEnv> = {}, turnCount = 5) {
  const input = makeInput({ turns: makeTurns(turnCount) });
  const draft: ContextDraft = buildNaiveDraft(input);
  const env: TechniqueEnv = {
    flags: { ...ALL_TECHNIQUES_ON },
    provider: "anthropic",
    language: "python",
    turns: input.turns,
    currentCode: CODE_60,
    lastCodeSent: null,
    storedSummary: null,
    ...overrides,
  };
  return { draft, env };
}

describe("stable_prefix", () => {
  it("marks the system message for caching and records the technique", () => {
    const { draft, env } = draftAndEnv();
    const out = applyPrefix(draft, env);
    expect(out.cacheSystem).toBe(true);
    expect(out.techniques).toEqual(["stable_prefix"]);
    expect(out.system).toBe(draft.system);
  });

  it("is not eligible on OpenAI below 1,024 system tokens, and says so", () => {
    const { draft, env } = draftAndEnv({ provider: "openai" });
    const out = applyPrefix(draft, env);
    expect(out.cacheSystem).toBe(false);
    expect(out.techniques).toEqual([]);
    expect(out.notes.join(" ")).toMatch(/system prompt is \d+ tokens, below the 1024-token minimum/);
  });

  it("is eligible on OpenAI at 1,024 tokens or more", () => {
    const { draft, env } = draftAndEnv({ provider: "openai" });
    const long = { ...draft, system: `${draft.system}\n${"filler words ".repeat(900)}` };
    expect(applyPrefix(long, env).techniques).toEqual(["stable_prefix"]);
  });

  it("is not eligible on Gemini below 2,048 system tokens, notes it, and never simulates cached tokens", () => {
    const { draft, env } = draftAndEnv({ provider: "google" });
    const out = applyPrefix(draft, env);
    expect(out.cacheSystem).toBe(false);
    expect(out.techniques).toEqual([]);
    expect(out.notes[0]).toMatch(
      /^cache_not_eligible: below Gemini implicit-caching minimum \(system prompt is \d+ tokens, minimum 2048\)$/,
    );
  });

  it("is eligible on Gemini at 2,048 tokens or more", () => {
    const { draft, env } = draftAndEnv({ provider: "google" });
    const long = { ...draft, system: `${draft.system}\n${"filler words ".repeat(1900)}` };
    expect(applyPrefix(long, env).techniques).toEqual(["stable_prefix"]);
  });

  it("flags timestamps and counters in the system prompt", () => {
    expect(findUnstableContent("Started 2026-11-27T10:15:00Z")).toEqual(["an ISO timestamp"]);
    expect(findUnstableContent("run 3 of 8")).toEqual(["a run or turn counter"]);
    expect(findUnstableContent(draftAndEnv().draft.system)).toEqual([]);
  });
});

describe("code_elision", () => {
  it("replaces code in earlier replies and clips explanations, keeping prompts verbatim", () => {
    const { draft } = draftAndEnv();
    const out = applyElision(draft);
    const original = makeTurns(5);
    const assistants = out.history.filter((message) => message.role === "assistant");
    for (const message of assistants) {
      expect(message.content).toContain(CODE_ELISION_NOTE);
      expect(message.content).not.toContain("value_10");
      const prose = message.content.split("\n\n")[0] ?? "";
      expect(prose.length).toBeLessThanOrEqual(EXPLANATION_LIMIT + 1);
    }
    const users = out.history.filter((message) => message.role === "user").map((m) => m.content);
    expect(users).toEqual(original.map((turn) => turn.prompt));
    expect(out.techniques).toEqual(["code_elision"]);
  });

  it("changes nothing and records nothing when replies hold no code", () => {
    const { draft } = draftAndEnv({}, 0);
    expect(applyElision(draft)).toBe(draft);
  });
});

describe("rolling_summary", () => {
  it("needs a summary only when more than 3 turns precede", () => {
    expect(summaryTarget(3)).toBeNull();
    expect(summaryTarget(4)).toBe(1);
    expect(summaryTarget(5)).toBe(2);
  });

  it("reuses a stored summary until it lags by 2 turns", () => {
    const turns = makeTurns(6);
    const stored = extractiveSummary(turns, 2, new Date(0));
    expect(reusableSummary(stored, 2)).toBe(stored);
    expect(reusableSummary(stored, 3)).toBe(stored);
    expect(reusableSummary(stored, 4)).toBeNull();
    expect(needsFreshSummary(7, stored)).toBe(true);
    expect(needsFreshSummary(6, stored)).toBe(false);
    expect(needsFreshSummary(3, null)).toBe(false);
  });

  it("keeps 3 verbatim turns when the stored summary lags by one", () => {
    const turns = makeTurns(6);
    const stored = extractiveSummary(turns, 2, new Date(0));
    const { draft, env } = draftAndEnv({ turns, storedSummary: stored }, 6);
    const out = applySummary(draft, env);
    expect(out.usedSummary).toBe(stored);
    expect(out.history).toHaveLength(6);
  });

  it("builds an extractive summary from prompts, pass counts, failing tests and constraints", () => {
    const turns = makeTurns(4);
    const summary = extractiveSummary(turns, 1, new Date(0));
    expect(summary.source).toBe("extractive");
    expect(summary.upToTurnIndex).toBe(1);
    expect(summary.decisions).toHaveLength(2);
    expect(summary.decisions[0]).toMatch(/^T0: .*\(3\/8 pass\)$/);
    expect(summary.openFailures).toEqual(["evicts the oldest key"]);
    expect(summary.constraints).toEqual(expect.arrayContaining(["capacity", "evict"]));
    expect(summary.goal.length).toBeLessThanOrEqual(120);
  });

  it("skips a summary that would not be smaller", () => {
    const tiny = makeTurns(4).map((turn) => ({ ...turn, prompt: "a", responseText: "b" }));
    const { draft, env } = draftAndEnv({ turns: tiny }, 4);
    const shortDraft = { ...draft, history: tiny.flatMap((t) => [
      { role: "user" as const, content: t.prompt },
      { role: "assistant" as const, content: t.responseText },
    ]) };
    const out = applySummary(shortDraft, { ...env, turns: tiny });
    expect(out.summary).toBeUndefined();
    expect(out.techniques).toEqual([]);
    expect(out.notes.join(" ")).toContain("rolling_summary: skipped");
  });
});

describe("diff_context", () => {
  it("sends full code when nothing was sent before", () => {
    const { draft, env } = draftAndEnv();
    const out = applyDiff(draft, env);
    expect(out.codeBlock).toContain("Current code in the editor:");
    expect(out.notes).toContain("full_code");
    expect(out.techniques).toEqual([]);
  });

  it("sends nothing when the editor is empty", () => {
    const { draft, env } = draftAndEnv({ currentCode: "" });
    expect(applyDiff(draft, env).codeBlock).toBeUndefined();
  });

  it("sends a short note when the code is unchanged", () => {
    const { draft, env } = draftAndEnv({ lastCodeSent: CODE_60 });
    const out = applyDiff(draft, env);
    expect(out.codeBlock).toBe("Current code is unchanged since it was last sent.");
    expect(out.techniques).toEqual(["diff_context"]);
  });

  it("falls back to full code when the diff covers more than 60% of the file", () => {
    const rewritten = makeCode(60).replace(/value_/g, "item_");
    const { draft, env } = draftAndEnv({ currentCode: rewritten, lastCodeSent: CODE_60 });
    const out = applyDiff(draft, env);
    expect(out.codeBlock).toContain("Current code in the editor:");
    expect(out.techniques).toEqual([]);
  });

  it("counts changed lines in the diff", () => {
    const edited = makeCode(60, [{ line: 20, text: "    value_x = 0" }]);
    const diff = diffCode(CODE_60, edited);
    expect(diff.changedLines).toBe(2);
    expect(diff.hunkLines).toBeLessThanOrEqual(8);
    expect(diff.text.startsWith("@@ ")).toBe(true);
  });
});
