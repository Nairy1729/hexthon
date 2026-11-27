import { describe, expect, it } from "vitest";
import {
  formatRanges,
  jaccard,
  joinNames,
  matchesWordStart,
  ngramCoverage,
  novelText,
  oneDecimal,
  plural,
  roundHalfUp,
  whichPrompts,
} from "./text";

describe("roundHalfUp", () => {
  it("rounds .5 up and survives float noise", () => {
    expect(roundHalfUp(2.5)).toBe(3);
    expect(roundHalfUp(2.4)).toBe(2);
    expect(roundHalfUp(0)).toBe(0);
    expect(roundHalfUp(10 * 0.35)).toBe(4);
    expect(roundHalfUp(0.1 + 0.2 + 2.2)).toBe(3);
  });
});

describe("matchesWordStart", () => {
  it("matches at the start of a word only", () => {
    expect(matchesWordStart("watch the rounding step", "round")).toBe(true);
    expect(matchesWordStart("a plain background", "round")).toBe(false);
    expect(matchesWordStart("Boundary case", "boundary")).toBe(true);
  });

  it("matches symbols anywhere and phrases across whitespace", () => {
    expect(matchesWordStart("the check is i<=n", "<=")).toBe(true);
    expect(matchesWordStart("off by  one", "off by one")).toBe(true);
    expect(matchesWordStart("anything", "")).toBe(false);
  });
});

describe("jaccard", () => {
  it("is 1 for identical word sets and 0 for disjoint ones", () => {
    expect(jaccard("write the cache", "Write the cache!")).toBe(1);
    expect(jaccard("alpha beta", "gamma delta")).toBe(0);
    expect(jaccard("", "")).toBe(0);
  });

  it("is the shared share of the union", () => {
    expect(jaccard("a b c d", "a b c e")).toBeCloseTo(3 / 5, 10);
  });
});

describe("ngramCoverage", () => {
  const reference = "return the result of every get in order and skip put operations";
  it("is 1 when the reference is pasted whole and 0 when unrelated", () => {
    expect(ngramCoverage(`please ${reference} thanks`, reference)).toBe(1);
    expect(ngramCoverage("write me a cache", reference)).toBe(0);
  });
});

describe("prose helpers", () => {
  it("collapses ranges", () => {
    expect(formatRanges([1, 2, 3, 5])).toBe("1-3, 5");
    expect(formatRanges([4])).toBe("4");
    expect(formatRanges([3, 2, 2, 7, 8])).toBe("2-3, 7-8");
  });

  it("says which prompts qualify", () => {
    expect(whichPrompts([], 4)).toBe("no prompt");
    expect(whichPrompts([1, 2, 3, 4], 4)).toBe("all 4 prompts");
    expect(whichPrompts([2, 3, 4], 4)).toBe("prompts 2-4");
    expect(whichPrompts([2], 4)).toBe("prompt 2");
    expect(whichPrompts([1], 1)).toBe("the only prompt");
  });

  it("formats lists and counts", () => {
    expect(joinNames(["a"])).toBe("a");
    expect(joinNames(["a", "b"])).toBe("a and b");
    expect(joinNames(["a", "b", "c"])).toBe("a, b, and c");
    expect(plural(1, "test")).toBe("1 test");
    expect(plural(3, "test")).toBe("3 tests");
    expect(oneDecimal(3.46)).toBe("3.5");
  });
});

describe("novelText", () => {
  const reference = "Return the result of every get in order. A missing key returns minus one.";
  it("drops lines copied from the reference and keeps the rest", () => {
    const text = `Return the result of every get in order.\nplease also handle capacity one\nA missing key returns minus one.`;
    expect(novelText(text, reference)).toBe("please also handle capacity one");
  });

  it("drops short lines made only of reference words", () => {
    expect(novelText("Output\nplease hurry up now", "Output rules and Input")).toBe("please hurry up now");
  });
});
