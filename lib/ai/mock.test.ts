import { describe, expect, it } from "vitest";
import { streamText } from "ai";
import { seedChallenges } from "@/lib/db/seed/index";
import { extractCode } from "./extract";
import { buildContext } from "@/lib/tokens/context/build";
import { countMessages, countTokens } from "@/lib/tokens/estimate";
import { ALL_TECHNIQUES_OFF } from "@/lib/tokens/flags";
import { makeInput, makeTurns } from "@/lib/tokens/__fixtures__/context";
import { toStreamTextInput } from "./prompts";
import {
  buildMockResponseText,
  chooseDebugReply,
  chooseMockCode,
  DEBUG_QUESTION,
  mentionsKeyword,
  chunkText,
  classifyPrompt,
  createMockModel,
  MOCK_MODEL_ID,
  type MockFixture,
} from "./mock";

const fixture: MockFixture = {
  language: "python",
  cleanCode: "def f():\n    return 1\n",
  buggyCode: "def f():\n    return 2\n",
};

const specificPrompt =
  "Write merge_intervals. Handle the empty list and touching intervals, sort by start first, and return merged pairs. See the examples in the tests tab.";

describe("classifyPrompt", () => {
  it("treats short prompts as vague", () => {
    expect(classifyPrompt("merge intervals, handle edge and empty")).toBe(
      "vague",
    );
  });

  it("treats long prompts with fewer than two keywords as vague", () => {
    expect(classifyPrompt("please write a function ".repeat(8))).toBe("vague");
    expect(classifyPrompt(`${"please write the function ".repeat(6)} test`)).toBe(
      "vague",
    );
  });

  it("treats long prompts with two keywords as specific", () => {
    expect(specificPrompt.length).toBeGreaterThanOrEqual(120);
    expect(classifyPrompt(specificPrompt)).toBe("specific");
  });
});

describe("chooseMockCode", () => {
  it("returns the buggy code for a vague prompt", () => {
    const choice = chooseMockCode("write the function", fixture);
    expect(choice).toMatchObject({ kind: "vague", buggy: true });
    expect(choice.code).toBe(fixture.buggyCode);
  });

  it("returns clean code for a specific prompt", () => {
    expect(chooseMockCode(specificPrompt, fixture).code).toBe(fixture.cleanCode);
  });

  it("returns clean code when the prompt asks for a fix", () => {
    for (const prompt of ["fix it", "the tests are failing", "there is a bug"]) {
      const choice = chooseMockCode(prompt, fixture);
      expect(choice).toMatchObject({ kind: "fix", buggy: false });
      expect(choice.code).toBe(fixture.cleanCode);
    }
  });

  it("returns clean code when no bug template applied", () => {
    const clean = { ...fixture, buggyCode: null };
    expect(chooseMockCode("write it", clean).code).toBe(clean.cleanCode);
  });
});

describe("buildMockResponseText", () => {
  it("wraps the code in one fenced block that extractCode can read", () => {
    const text = buildMockResponseText("write it", fixture);
    expect(extractCode(text, "python")).toBe(fixture.buggyCode?.trim());
    expect(text.match(/```/g)).toHaveLength(2);
  });
});

describe("chunkText", () => {
  it("splits into chunks of at most the size", () => {
    expect(chunkText("abcdefg", 3)).toEqual(["abc", "def", "g"]);
    expect(chunkText("", 3)).toEqual([]);
  });
});

describe("createMockModel", () => {
  it("streams the response and reports usage through streamText", async () => {
    const model = createMockModel(fixture, { chunkDelayMs: 0 });
    expect(model.modelId).toBe(MOCK_MODEL_ID);
    const result = streamText({
      model,
      instructions: "SYSTEM",
      messages: [{ role: "user", content: "write it" }],
    });
    const pieces: string[] = [];
    for await (const piece of result.textStream) pieces.push(piece);
    const text = pieces.join("");
    expect(pieces.length).toBeGreaterThan(1);
    expect(extractCode(text, "python")).toBe(fixture.buggyCode?.trim());
    const usage = await result.usage;
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
  });
});

describe("mock responses stream the exact seed reference solution", () => {
  const prompts = {
    specific: specificPrompt,
    fix: "the tests are failing, please fix it",
  };
  for (const challenge of seedChallenges) {
    for (const reference of challenge.referenceSolutions) {
      for (const [kind, prompt] of Object.entries(prompts)) {
        it(`${challenge.slug} / ${reference.language} / ${kind}`, () => {
          const response = buildMockResponseText(prompt, {
            language: reference.language,
            cleanCode: reference.code,
            buggyCode: null,
          });
          expect(extractCode(response, reference.language)).toBe(reference.code.trim());
        });
      }
    }
  }
});
describe("mock assistant while debugging", () => {
  const fixed = "def f(a):\n    return round(a, 1)\n";
  const mutated = "def f(a):\n    return a\n";
  const debugFixture: MockFixture = {
    language: "python",
    cleanCode: fixed,
    buggyCode: null,
    debug: { preInjectionCode: fixed, localizationKeywords: ["round", "decimal", "avgLatency"] },
  };
  const failing = {
    passedCount: 5,
    totalCount: 8,
    publicFailing: ["average latency per status"],
    hiddenFailing: 2,
  };
  const withCode: MockFixture = { ...debugFixture, currentCode: mutated };
  const fence = "```";
  const ask = (prompt: string) =>
    [
      prompt,
      "",
      "[Debug context]",
      "Current code in the editor:",
      `${fence}python`,
      mutated.trimEnd(),
      fence,
      "Latest run: 5 of 8 tests passed.",
      "Failing public tests:",
      ...failing.publicFailing.map((name) => `- ${name}`),
      "2 hidden tests failing.",
    ].join("\n");

  it("answers a vague prompt with a question and no code", () => {
    const text = buildMockResponseText(ask("fix it"), debugFixture);
    expect(text).toBe(DEBUG_QUESTION);
    expect(extractCode(text, "python")).toBeNull();
  });

  it("returns the candidate's own fixed code for a prompt naming the defect area", () => {
    const text = buildMockResponseText(ask("I think the decimal handling is off"), debugFixture);
    expect(extractCode(text, "python")).toBe(fixed.trim());
    expect(text.split("\n\n")[0]?.match(/\./g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("accepts a long fix request that names a failing public test", () => {
    const prompt =
      "The tests are failing: the average latency per status case does not match what I expect, please find the bug.";
    expect(prompt.length).toBeGreaterThanOrEqual(80);
    expect(chooseDebugReply(ask(prompt), withCode).kind).toBe("localized");
  });

  it("accepts a long fix request that quotes a line of the current code", () => {
    const prompt =
      "There is a bug and tests are failing somewhere. Is `return a` really what this function should do for the input?";
    expect(chooseDebugReply(ask(prompt), withCode).kind).toBe("localized");
  });

  it("rejects a short fix request even when it names a failing test", () => {
    expect(chooseDebugReply(ask("fix average latency per status"), debugFixture).kind).toBe(
      "question",
    );
  });

  it("does not let the context block trigger a keyword hit", () => {
    const fixtureWithCodeKeyword: MockFixture = {
      ...debugFixture,
      debug: { preInjectionCode: fixed, localizationKeywords: ["return"] },
    };
    expect(chooseDebugReply(ask("fix it"), fixtureWithCodeKeyword).kind).toBe("question");
  });

  it("behaves as before when no defect is injected", () => {
    const text = buildMockResponseText(specificPrompt, { ...debugFixture, debug: undefined });
    expect(extractCode(text, "python")).toBe(fixed.trim());
  });
});

describe("mentionsKeyword", () => {
  it("matches on word starts, case-insensitively", () => {
    expect(mentionsKeyword("The Rounding looks wrong", "round")).toBe(true);
    expect(mentionsKeyword("check avglatency", "avgLatency")).toBe(true);
  });

  it("does not match inside a word", () => {
    expect(mentionsKeyword("I forget the target", "get")).toBe(false);
    expect(mentionsKeyword("around the block", "round")).toBe(false);
  });

  it("matches symbols anywhere", () => {
    expect(mentionsKeyword("should be a[0] <= b[1]", "<=")).toBe(true);
  });
});
describe("mock usage with built context", () => {
  async function run(messages: ReturnType<typeof buildContext>["messages"]) {
    const input = toStreamTextInput(messages);
    const result = streamText({
      model: createMockModel(fixture, { chunkDelayMs: 0 }),
      instructions: input.instructions,
      messages: input.messages,
    });
    for await (const piece of result.textStream) void piece;
    return { usage: await result.usage, text: await result.text };
  }

  const first = buildContext(makeInput({ turns: [] }));
  const later = buildContext(makeInput({ turns: makeTurns(2) }));

  it("counts exactly the messages the builder produced", async () => {
    const { usage } = await run(later.messages);
    expect(usage.inputTokens).toBe(countMessages(later.messages));
    expect(usage.inputTokens).toBe(later.promptTokensEstimated);
  });

  it("simulates no cache hit on the first turn", async () => {
    const { usage } = await run(first.messages);
    expect(usage.inputTokenDetails.cacheReadTokens ?? 0).toBe(0);
  });

  it("simulates a cache hit of the system prompt tokens after the first turn", async () => {
    const { usage } = await run(later.messages);
    expect(usage.inputTokenDetails.cacheReadTokens).toBe(countTokens(later.messages[0]?.content ?? ""));
  });

  it("simulates no cache hit when stable_prefix is off", async () => {
    const off = buildContext(makeInput({ turns: makeTurns(2), flags: ALL_TECHNIQUES_OFF }));
    const { usage } = await run(off.messages);
    expect(usage.inputTokenDetails.cacheReadTokens ?? 0).toBe(0);
  });

  it("classifies the candidate's words, not the code in the context block", async () => {
    // "return" and "test" appear in the code and statement; the prompt is vague.
    const vague = buildContext(makeInput({ turns: [], prompt: "write it" }));
    const { text } = await run(vague.messages);
    expect(extractCode(text, "python")).toBe(fixture.buggyCode?.trim());
  });
});
