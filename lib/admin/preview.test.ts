import { describe, expect, it } from "vitest";
import { previewVerdict } from "./preview";

describe("previewVerdict", () => {
  it("accepts 1 to total-1 failures", () => {
    expect(previewVerdict({ applied: true, failed: 2, total: 8 })).toEqual({
      tone: "acceptable",
      label: "breaks 2 of 8 — acceptable",
    });
    expect(previewVerdict({ applied: true, failed: 7, total: 8 }).tone).toBe("acceptable");
  });

  it("skips a template that breaks nothing or does not apply", () => {
    expect(previewVerdict({ applied: true, failed: 0, total: 8 }).label).toBe("breaks 0 — will be skipped");
    expect(previewVerdict({ applied: false, failed: 0, total: 8 }).tone).toBe("skipped");
  });

  it("marks breaking every test as a last resort", () => {
    expect(previewVerdict({ applied: true, failed: 8, total: 8 })).toEqual({
      tone: "last_resort",
      label: "breaks all — last resort only",
    });
  });
});
