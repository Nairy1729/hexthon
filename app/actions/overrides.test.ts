import { describe, expect, it, vi } from "vitest";

const persona = vi.hoisted(() => ({ current: "candidate" as "candidate" | "evaluator" | "admin" }));
const service = vi.hoisted(() => ({
  overrideScore: vi.fn(async () => ({ totalOverridden: 77 })),
  clearScoreOverride: vi.fn(async () => ({ totalOverridden: null })),
}));

vi.mock("@/lib/persona", () => ({ getPersona: async () => persona.current }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/scoring/service", () => ({
  OverrideRejected: class OverrideRejected extends Error {},
  ScorecardNotFound: class ScorecardNotFound extends Error {},
  ...service,
}));

const ID = "7d4d4e7e-0f43-4a1d-9a63-5c1f3d1d9e11";
const input = { sessionId: ID, component: "debug_test_cases", value: 15, reason: "Fixed it by hand in the editor." };

describe("override Server Actions", () => {
  it("refuses a candidate without touching the scorecard", async () => {
    persona.current = "candidate";
    const { overrideComponent, clearComponentOverride } = await import("./overrides");
    expect(await overrideComponent(input)).toEqual({ ok: false, error: "forbidden" });
    expect(await clearComponentOverride(ID, "debug_test_cases")).toEqual({ ok: false, error: "forbidden" });
    expect(service.overrideScore).not.toHaveBeenCalled();
    expect(service.clearScoreOverride).not.toHaveBeenCalled();
  });

  it("lets an evaluator override and clear", async () => {
    persona.current = "evaluator";
    const { overrideComponent, clearComponentOverride } = await import("./overrides");
    expect(await overrideComponent(input)).toEqual({ ok: true, totalOverridden: 77 });
    expect(await clearComponentOverride(ID, "debug_test_cases")).toEqual({ ok: true, totalOverridden: null });
  });

  it("rejects a malformed request", async () => {
    persona.current = "evaluator";
    const { overrideComponent } = await import("./overrides");
    expect(await overrideComponent({ ...input, component: "bogus" })).toEqual({ ok: false, error: "invalid_request" });
  });
});
