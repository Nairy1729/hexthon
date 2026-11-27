import { describe, expect, it } from "vitest";
import {
  ALL_TECHNIQUES_ON,
  activeTechniqueCount,
  parseTechniqueEnv,
  resolveTechniqueFlags,
} from "./flags";

describe("parseTechniqueEnv", () => {
  it("defaults to all four when unset or blank", () => {
    expect(parseTechniqueEnv(undefined)).toEqual(ALL_TECHNIQUES_ON);
    expect(parseTechniqueEnv("  ")).toEqual(ALL_TECHNIQUES_ON);
  });

  it("enables only the listed techniques and ignores unknown names", () => {
    expect(parseTechniqueEnv("code_elision, diff_context, bogus")).toEqual({
      stable_prefix: false,
      code_elision: true,
      rolling_summary: false,
      diff_context: true,
    });
  });
});

describe("resolveTechniqueFlags", () => {
  const override = { code_elision: false, diff_context: false };

  it("applies the override for the admin persona only", () => {
    const admin = resolveTechniqueFlags({ envValue: undefined, override, persona: "admin" });
    expect(admin.code_elision).toBe(false);
    expect(admin.stable_prefix).toBe(true);
    for (const persona of ["candidate", "evaluator", null, undefined]) {
      expect(resolveTechniqueFlags({ envValue: undefined, override, persona })).toEqual(
        ALL_TECHNIQUES_ON,
      );
    }
  });

  it("counts active techniques", () => {
    expect(activeTechniqueCount(ALL_TECHNIQUES_ON)).toBe(4);
    expect(activeTechniqueCount(parseTechniqueEnv("stable_prefix"))).toBe(1);
  });
});
