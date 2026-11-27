import { describe, expect, it } from "vitest";
import { applyTransform } from "./transform";

describe("applyTransform", () => {
  it("replaces only the selected regex occurrence", () => {
    const result = applyTransform("a <= b <= c", {
      type: "regex_replace",
      pattern: "<=",
      flags: "",
      replacement: "<",
      occurrence: 2,
    });
    expect(result.applied).toBe(true);
    expect(result.code).toBe("a <= b < c");
    expect(result.diff.length).toBeGreaterThan(0);
    expect(result.diff).toContain("@@");
  });

  it("deletes only the selected matching line", () => {
    const result = applyTransform("keep\nremove me\nremove me\nstay", {
      type: "line_delete",
      pattern: "^remove me$",
      occurrence: 2,
    });
    expect(result.applied).toBe(true);
    expect(result.code).toBe("keep\nremove me\nstay");
    expect(result.diff.length).toBeGreaterThan(0);
  });

  it("adds delta to the selected captured number", () => {
    const result = applyTransform("a=1; a=10;", {
      type: "constant_shift",
      pattern: "a=(\\d+)",
      delta: 1,
      occurrence: 2,
    });
    expect(result.applied).toBe(true);
    expect(result.code).toBe("a=1; a=11;");
    expect(result.diff.length).toBeGreaterThan(0);
  });

  it("returns applied false and an empty diff when the occurrence is missing", () => {
    const regex = applyTransform("abc", {
      type: "regex_replace",
      pattern: "z",
      flags: "",
      replacement: "q",
      occurrence: 1,
    });
    const line = applyTransform("keep\nstay", {
      type: "line_delete",
      pattern: "^missing$",
      occurrence: 1,
    });
    const shift = applyTransform("a=1", {
      type: "constant_shift",
      pattern: "a=(\\d+)",
      delta: 1,
      occurrence: 2,
    });
    for (const result of [regex, line, shift]) {
      expect(result.applied).toBe(false);
      expect(result.diff).toBe("");
    }
    expect(regex.code).toBe("abc");
    expect(line.code).toBe("keep\nstay");
    expect(shift.code).toBe("a=1");
  });
});
