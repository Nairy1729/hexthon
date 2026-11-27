import { describe, expect, it } from "vitest";
import { challenge, CODE_60, makeCode, makeInput, makeTurns } from "../__fixtures__/context";
import { countMessages } from "../estimate";
import { ALL_TECHNIQUES_OFF } from "../flags";
import type { TechniqueKey } from "../types";
import { buildContext } from "./build";

function only(key: TechniqueKey) {
  return { ...ALL_TECHNIQUES_OFF, [key]: true };
}

describe("buildContext", () => {
  it("cuts a 5-turn request by at least 40% against the naive request", () => {
    const built = buildContext(makeInput());
    expect(built.rawTokensEstimated).toBe(countMessages(built.rawMessages));
    expect(built.promptTokensEstimated).toBe(countMessages(built.messages));
    expect(built.promptTokensEstimated).toBeLessThanOrEqual(built.rawTokensEstimated * 0.6);
    expect(built.techniques).toEqual(
      expect.arrayContaining(["stable_prefix", "code_elision", "rolling_summary"]),
    );
  });

  it("reproduces the naive request exactly with every flag off", () => {
    const built = buildContext(makeInput({ flags: { ...ALL_TECHNIQUES_OFF } }));
    expect(built.messages).toEqual(built.rawMessages);
    expect(built.promptTokensEstimated).toBe(built.rawTokensEstimated);
    expect(built.contextBreakdown).toEqual(built.rawBreakdown);
    expect(built.techniques).toEqual([]);
  });

  it("reduces tokens with code_elision, rolling_summary and diff_context individually", () => {
    const base = buildContext(makeInput({ flags: { ...ALL_TECHNIQUES_OFF } }));
    const withDiff = makeInput({
      flags: only("diff_context"),
      session: {
        phase: "generating",
        language: "python",
        lastCodeSent: CODE_60,
        contextSummary: null,
      },
    });
    for (const input of [
      makeInput({ flags: only("code_elision") }),
      makeInput({ flags: only("rolling_summary") }),
      withDiff,
    ]) {
      const built = buildContext(input);
      expect(built.promptTokensEstimated).toBeLessThan(base.promptTokensEstimated);
    }
  });

  it("stable_prefix marks the prefix for caching and leaves the token count unchanged", () => {
    const base = buildContext(makeInput({ flags: { ...ALL_TECHNIQUES_OFF } }));
    const built = buildContext(makeInput({ flags: only("stable_prefix") }));
    expect(built.messages[0]?.cache).toBe(true);
    expect(built.techniques).toEqual(["stable_prefix"]);
    expect(built.promptTokensEstimated).toBe(base.promptTokensEstimated);
  });

  it("does not record stable_prefix for a short OpenAI prefix", () => {
    const built = buildContext(makeInput({ flags: only("stable_prefix"), provider: "openai" }));
    expect(built.techniques).toEqual([]);
    expect(built.notes.some((note) => note.startsWith("cache_not_eligible"))).toBe(true);
  });

  it("keeps the system prompt byte-identical across turn counts and phases", () => {
    const systems = [
      buildContext(makeInput({ turns: [] })),
      buildContext(makeInput({ turns: makeTurns(2) })),
      buildContext(makeInput({ turns: makeTurns(7) })),
      buildContext(makeInput({ session: { phase: "debugging", language: "python", lastCodeSent: null, contextSummary: null } })),
    ].map((built) => built.messages[0]?.content);
    expect(new Set(systems).size).toBe(1);
  });

  it("puts the debugging line in the final context block, not the system prompt", () => {
    const built = buildContext(
      makeInput({
        session: { phase: "debugging", language: "python", lastCodeSent: null, contextSummary: null },
      }),
    );
    const last = built.messages.at(-1)?.content ?? "";
    expect(last).toContain("[Debug context]");
    expect(last).toContain("A defect was introduced");
    expect(built.messages[0]?.content).not.toContain("A defect was introduced");
  });

  it("sends full code on the first request and only hunks after a 3-line change", () => {
    const first = buildContext(makeInput({ flags: only("diff_context") }));
    expect(first.messages.at(-1)?.content).toContain(CODE_60.split("\n")[10] ?? "");
    expect(first.notes).toContain("full_code");

    const edited = makeCode(60, [
      { line: 30, text: "    value_changed_a = 1" },
      { line: 31, text: "    value_changed_b = 2" },
      { line: 32, text: "    value_changed_c = 3" },
    ]);
    const second = buildContext(
      makeInput({
        flags: only("diff_context"),
        currentCode: edited,
        session: { phase: "generating", language: "python", lastCodeSent: CODE_60, contextSummary: null },
      }),
    );
    const last = second.messages.at(-1)?.content ?? "";
    expect(last).toContain("```diff");
    expect(last).toContain("+    value_changed_a = 1");
    expect(last).toContain("Only changed regions are shown");
    expect(last).not.toContain("value_50 ");
    expect(second.contextBreakdown.code).toBeLessThan(second.rawBreakdown.code / 3);
  });

  it("sends no code section when the editor is empty", () => {
    const built = buildContext(makeInput({ currentCode: "  \n" }));
    expect(built.contextBreakdown.code).toBe(0);
    expect(built.codeSent).toBeNull();
  });

  it("uses a summary only when more than 3 turns precede, and keeps the last 2 turns verbatim", () => {
    const three = buildContext(makeInput({ turns: makeTurns(3), flags: only("rolling_summary") }));
    expect(three.techniques).toEqual([]);
    expect(three.contextBreakdown.summary).toBe(0);

    const turns = makeTurns(5);
    const five = buildContext(makeInput({ turns, flags: only("rolling_summary") }));
    expect(five.techniques).toEqual(["rolling_summary"]);
    expect(five.summaryUsed?.upToTurnIndex).toBe(2);
    const sent = five.messages.map((message) => message.content);
    expect(sent.some((content) => content.startsWith("Session summary (turns 0-2)"))).toBe(true);
    for (const turn of turns.slice(-2)) {
      expect(sent).toContain(turn.prompt);
      expect(sent).toContain(turn.responseText);
    }
    for (const turn of turns.slice(0, 3)) expect(sent).not.toContain(turn.prompt);
  });

  it("keeps sections summing to the total", () => {
    for (const flags of [only("rolling_summary"), makeInput().flags, ALL_TECHNIQUES_OFF]) {
      const built = buildContext(makeInput({ flags }));
      for (const breakdown of [built.contextBreakdown, built.rawBreakdown]) {
        const { system, summary, history, code, prompt, total } = breakdown;
        expect(system + summary + history + code + prompt).toBe(total);
      }
    }
  });

  it("never carries hidden test detail", () => {
    const built = buildContext(makeInput());
    const text = built.messages.map((message) => message.content).join("\n");
    expect(text).toContain("1 hidden test failing.");
    expect(challenge.title).toBe("LRU cache");
    expect(text).not.toMatch(/expected|preInjection/i);
  });
});
