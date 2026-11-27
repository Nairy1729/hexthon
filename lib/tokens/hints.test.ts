import { describe, expect, it } from "vitest";
import { challenge, CODE_60 } from "./__fixtures__/context";
import { analyzePrompt, MAX_HINTS, type AnalyzeInput } from "./hints";

const base: AnalyzeInput = {
  prompt: "Make get on a missing key return -1 and keep the capacity of 1 case working when evicting.",
  statementMd: challenge.statementMd,
  currentCode: CODE_60,
  priorPrompts: [],
  phase: "generating",
  lastRunSummary: { publicFailing: ["evicts the oldest key"], passedCount: 6, totalCount: 8 },
};

const codes = (input: Partial<AnalyzeInput>) =>
  analyzePrompt({ ...base, ...input }).map((hint) => hint.code);

describe("analyzePrompt", () => {
  it("returns no hints for a clean prompt", () => {
    expect(analyzePrompt(base)).toEqual([]);
  });

  it("returns no hints for an empty prompt", () => {
    expect(analyzePrompt({ ...base, prompt: "  " })).toEqual([]);
  });

  it("statement_repeat: warns and offers a fix that drops the repeated sentences", () => {
    const prompt =
      "Implement an LRU cache that evicts the least recently used key when capacity is exceeded. Also return -1 for a missing key.";
    const [hint] = analyzePrompt({ ...base, prompt });
    expect(hint?.code).toBe("statement_repeat");
    expect(hint?.severity).toBe("warn");
    expect(hint?.detail).toMatch(/^Repeats \d+ tokens of the problem statement\. The assistant already has it\.$/);
    expect(hint?.fix?.kind).toBe("replace");
    expect(hint?.fix?.text).toBe("Also return -1 for a missing key.");
    expect(hint?.fix?.removedTokens).toBeGreaterThan(0);
    expect(hint?.estimatedWaste).toBe(hint?.fix?.removedTokens);
  });

  it("statement_repeat: ignores a small overlap", () => {
    expect(codes({ prompt: `${base.prompt} Evicts the least recently used key.` })).toEqual([]);
  });

  it("code_paste: warns at 5 or more pasted lines and the fix removes them", () => {
    const pasted = CODE_60.split("\n").slice(5, 11).join("\n");
    const prompt = `Why does this fail on the capacity of 1 case?\n${pasted}`;
    const [hint] = analyzePrompt({ ...base, prompt });
    expect(hint?.code).toBe("code_paste");
    expect(hint?.detail).toBe(
      "Pasted 6 lines already in the editor. Your current code is sent automatically (only changed regions).",
    );
    expect(hint?.fix?.text).toBe("Why does this fail on the capacity of 1 case?");
  });

  it("code_paste: stays quiet below 5 lines", () => {
    const pasted = CODE_60.split("\n").slice(5, 9).join("\n");
    expect(codes({ prompt: `Why does this fail on the capacity of 1 case?\n${pasted}` })).toEqual([]);
  });

  it("near_duplicate: names the earlier prompt and its result", () => {
    const [hint] = analyzePrompt({
      ...base,
      priorPrompts: [
        { text: "Something else entirely about sorting.", passed: 2, total: 8 },
        { text: base.prompt, passed: 5, total: 8 },
      ],
    });
    expect(hint?.code).toBe("near_duplicate");
    expect(hint?.detail).toBe(
      "Nearly identical to prompt 2, which reached 5/8. Say what should change.",
    );
  });

  it("near_duplicate: allows a prompt that changes the request", () => {
    expect(
      codes({ priorPrompts: [{ text: "Write the whole class from scratch please.", passed: 0, total: 8 }] }),
    ).toEqual([]);
  });

  it("vague: flags a short prompt with no test name, edge term or identifier", () => {
    const [hint] = analyzePrompt({ ...base, prompt: "make it work please" });
    expect(hint?.code).toBe("vague");
    expect(hint?.severity).toBe("info");
    expect(hint?.estimatedWaste).toBe(0);
    expect(hint?.detail).toBe(
      "Short prompt without constraints. Name a failing test or the expected behaviour to avoid extra turns.",
    );
  });

  it("vague: accepts a failing test name, an edge term, or a code identifier", () => {
    expect(codes({ prompt: "fix evicts the oldest key" })).toEqual([]);
    expect(codes({ prompt: "handle the empty case" })).toEqual([]);
    expect(codes({ prompt: "rename value_3 please" })).toEqual([]);
  });

  it("oversized: flags more than 600 tokens", () => {
    const prompt = `${base.prompt} ${"Consider another detail about the cache behaviour. ".repeat(110)}`;
    const found = analyzePrompt({ ...base, prompt }).find((hint) => hint.code === "oversized");
    expect(found?.severity).toBe("info");
    expect(found?.detail).toMatch(/^Long prompt \(\d+ tokens\)\. Keep the request and the constraint list\.$/);
    expect(found?.estimatedWaste).toBeGreaterThan(0);
  });

  it("returns at most 3 hints with warnings first", () => {
    const pasted = CODE_60.split("\n").slice(5, 11).join("\n");
    const prompt = `Implement an LRU cache that evicts the least recently used key when capacity is exceeded.\n${pasted}\n${"Another detail about the cache. ".repeat(120)}`;
    const hints = analyzePrompt({
      ...base,
      prompt,
      priorPrompts: [{ text: prompt, passed: 1, total: 8 }],
    });
    expect(hints.length).toBeLessThanOrEqual(MAX_HINTS);
    expect(hints[0]?.severity).toBe("warn");
    const severities = hints.map((hint) => hint.severity);
    expect([...severities].sort()).toEqual(severities.slice().sort());
    expect(severities.indexOf("info")).toBeGreaterThanOrEqual(
      severities.lastIndexOf("warn"),
    );
  });
});
