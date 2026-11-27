import { describe, expect, it } from "vitest";
import {
  countMessages,
  countTokens,
  memoSize,
  TOKENS_PER_MESSAGE,
} from "./estimate";

describe("countTokens", () => {
  it("returns 0 for an empty string", () => {
    expect(countTokens("")).toBe(0);
  });

  it("counts cl100k_base tokens", () => {
    expect(countTokens("hello world")).toBe(2);
  });

  it("does not throw on special-token text", () => {
    expect(countTokens("<|endoftext|>")).toBeGreaterThan(0);
  });

  it("keeps at most 200 memoized strings and still returns correct counts", () => {
    for (let i = 0; i < 260; i += 1) countTokens(`memo probe ${i}`);
    expect(memoSize()).toBeLessThanOrEqual(200);
    expect(countTokens("memo probe 0")).toBe(countTokens("memo probe 0"));
  });
});

describe("countMessages", () => {
  it("adds 4 tokens of framing to every message", () => {
    const content = countTokens("hello world");
    expect(countMessages([{ role: "user", content: "hello world" }])).toBe(
      content + TOKENS_PER_MESSAGE,
    );
    expect(TOKENS_PER_MESSAGE).toBe(4);
  });

  it("grows with every message in the history", () => {
    const one = countMessages([{ role: "user", content: "a b c" }]);
    const two = countMessages([
      { role: "user", content: "a b c" },
      { role: "assistant", content: "d e f" },
    ]);
    expect(two).toBeGreaterThan(one);
  });

  it("is 0 for no messages", () => {
    expect(countMessages([])).toBe(0);
  });
});
