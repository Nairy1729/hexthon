import { describe, expect, it } from "vitest";
import { PERSONAS } from "@/lib/persona";
import { resolveAudience } from "./audience";

describe("resolveAudience", () => {
  it("always redacts for audience=candidate, whatever the persona", () => {
    for (const persona of PERSONAS) {
      expect(resolveAudience(persona, "candidate")).toBe("candidate");
    }
  });

  it("always redacts for the candidate persona, even when evaluator detail is requested", () => {
    expect(resolveAudience("candidate", "evaluator")).toBe("candidate");
    expect(resolveAudience("candidate", undefined)).toBe("candidate");
  });

  it("gives evaluator detail only to the evaluator and admin personas", () => {
    expect(resolveAudience("evaluator", undefined)).toBe("evaluator");
    expect(resolveAudience("admin", undefined)).toBe("evaluator");
    expect(resolveAudience("evaluator", "evaluator")).toBe("evaluator");
    expect(resolveAudience("admin", "evaluator")).toBe("evaluator");
  });

  it("falls back to the redacted copy for an unknown persona", () => {
    expect(resolveAudience("guest" as never, undefined)).toBe("candidate");
  });
});
