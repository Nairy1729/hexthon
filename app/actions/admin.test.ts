import { beforeEach, describe, expect, it, vi } from "vitest";

const persona = vi.hoisted(() => ({ current: "candidate" as "candidate" | "evaluator" | "admin" }));
const mutations = vi.hoisted(() => ({
  saveRubric: vi.fn(async () => ({ ok: true, id: "x", updatedAt: "now", checklist: { items: [], passed: true, failing: [] } })),
  publishChallenge: vi.fn(),
  duplicateChallenge: vi.fn(),
  enforcePublishGate: vi.fn(async () => ({ unpublished: false })),
}));

vi.mock("@/lib/persona", () => ({ getPersona: async () => persona.current }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin/mutations", () => ({
  saveDetails: vi.fn(),
  saveTests: vi.fn(),
  saveReference: vi.fn(),
  saveBugTemplates: vi.fn(),
  unpublishChallenge: vi.fn(),
  ...mutations,
}));
vi.mock("@/lib/admin/verify", () => ({ verifyReference: vi.fn(), previewTemplate: vi.fn() }));
vi.mock("@/lib/admin/queries", () => ({ getAdminChallenge: vi.fn() }));

const ID = "7d4d4e7e-0f43-4a1d-9a63-5c1f3d1d9e11";

describe("admin Server Actions", () => {
  beforeEach(() => {
    mutations.saveRubric.mockClear();
    mutations.publishChallenge.mockClear();
  });

  it.each(["candidate", "evaluator"] as const)("refuses the %s persona with forbidden", async (who) => {
    persona.current = who;
    const { saveRubricAction, setPublishedAction, duplicateChallengeAction } = await import("./admin");
    const rubric = { promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 };
    expect(await saveRubricAction(ID, rubric)).toEqual({ ok: false, error: "forbidden" });
    expect(await setPublishedAction(ID, true)).toEqual({ ok: false, error: "forbidden" });
    expect(await duplicateChallengeAction(ID)).toEqual({ ok: false, error: "forbidden" });
    expect(mutations.saveRubric).not.toHaveBeenCalled();
    expect(mutations.publishChallenge).not.toHaveBeenCalled();
  });

  it("lets the admin through and validates the input", async () => {
    persona.current = "admin";
    const { saveRubricAction } = await import("./admin");
    const ok = await saveRubricAction(ID, { promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 });
    expect(ok).toMatchObject({ ok: true });
    expect(mutations.saveRubric).toHaveBeenCalledTimes(1);

    const bad = await saveRubricAction(ID, { promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 25 });
    expect(bad).toMatchObject({ ok: false, error: "invalid" });
    expect(mutations.saveRubric).toHaveBeenCalledTimes(1);
  });

  it("re-runs the publish gate after a successful save", async () => {
    persona.current = "admin";
    mutations.enforcePublishGate.mockClear();
    const { saveRubricAction } = await import("./admin");
    await saveRubricAction(ID, { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 });
    expect(mutations.enforcePublishGate).toHaveBeenCalledWith(ID);
  });
});
