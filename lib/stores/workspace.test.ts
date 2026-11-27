import { describe, expect, it } from "vitest";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import { canAutoApply, createWorkspaceStore, toClosedReason } from "./workspace";

function run(id: string, runNumber: number): CandidateRunDto {
  return {
    id,
    runNumber,
    createdAt: "2026-11-27T10:00:00Z",
    status: "completed",
    language: "python",
    turnIndex: null,
    codeHash: "hash",
    isInjectionBaseline: false,
    passedCount: 8,
    totalCount: 8,
    publicPassed: 3,
    publicTotal: 3,
    hiddenPassed: 5,
    hiddenTotal: 5,
    weightedScore: 1,
    durationMs: 100,
    results: [],
    failure: null,
    executor: { kind: "local", isolation: "process" },
    queueWaitMs: 0,
  };
}

describe("applyInjection", () => {
  it("replaces the editor without a dirty check and shows the baseline run", () => {
    const store = createWorkspaceStore({ code: "clean", tokensUsed: 0 });
    store.getState().setCode("clean plus unsaved edit");
    store.getState().hydrateRuns([run("r1", 1)]);
    const baseline = { ...run("r2", 2), isInjectionBaseline: true, passedCount: 5 };
    store.getState().applyInjection("mutated", baseline);
    expect(store.getState()).toMatchObject({
      code: "mutated",
      savedCode: "mutated",
      isDirty: false,
      saveState: "saved",
      selectedRunId: "r2",
      lastAppliedCode: "mutated",
    });
    expect(store.getState().runs.map((item) => item.id)).toEqual(["r2", "r1"]);
  });

  it("does not duplicate the baseline when applied twice", () => {
    const store = createWorkspaceStore({ code: "clean", tokensUsed: 0 });
    const baseline = { ...run("r2", 1), isInjectionBaseline: true };
    store.getState().applyInjection("mutated", baseline);
    store.getState().applyInjection("mutated", baseline);
    expect(store.getState().runs).toHaveLength(1);
  });
});

describe("workspace store", () => {
  it("starts saved with the server code", () => {
    const store = createWorkspaceStore({ code: "x = 1", tokensUsed: 40 });
    expect(store.getState()).toMatchObject({
      code: "x = 1",
      isDirty: false,
      saveState: "saved",
      tokensUsed: 40,
    });
  });

  it("marks edits unsaved and clears when they revert", () => {
    const store = createWorkspaceStore({ code: "a", tokensUsed: 0 });
    store.getState().setCode("ab");
    expect(store.getState()).toMatchObject({ isDirty: true, saveState: "unsaved" });
    store.getState().setCode("a");
    expect(store.getState()).toMatchObject({ isDirty: false, saveState: "saved" });
  });

  it("stays dirty when the user types during a save", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().setCode("one");
    store.getState().markSaving();
    store.getState().setCode("one two");
    expect(store.getState().saveState).toBe("saving");
    store.getState().markSaved("one", 1000);
    expect(store.getState()).toMatchObject({
      isDirty: true,
      saveState: "unsaved",
      lastSavedAt: 1000,
    });
    store.getState().markSaved("one two", 2000);
    expect(store.getState()).toMatchObject({ isDirty: false, saveState: "saved" });
  });

  it("returns to unsaved after a failed save", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().setCode("x");
    store.getState().markSaving();
    store.getState().markSaveFailed();
    expect(store.getState().saveState).toBe("unsaved");
  });

  it("records assistant code and clears a declined turn", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().declineAutoApply(2);
    store.getState().applyAssistantCode("def f(): pass");
    expect(store.getState()).toMatchObject({
      code: "def f(): pass",
      lastAppliedCode: "def f(): pass",
      declinedTurnIndex: null,
      isDirty: true,
    });
  });
});

describe("canAutoApply", () => {
  it("applies to an empty editor", () => {
    expect(canAutoApply("", null, null)).toBe(true);
    expect(canAutoApply("  \n", null, null)).toBe(true);
  });

  it("applies when the editor still holds the last applied code", () => {
    expect(canAutoApply("v1", "v1", null)).toBe(true);
  });

  it("applies after a reload when the editor matches the previous snapshot", () => {
    expect(canAutoApply("v1", null, "v1")).toBe(true);
  });

  it("does not apply over manual edits", () => {
    expect(canAutoApply("v1 edited", "v1", "v1")).toBe(false);
    expect(canAutoApply("mine", null, null)).toBe(false);
  });
});

describe("workspace store runs", () => {
  it("ignores a second run trigger while one is in flight", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    expect(store.getState().beginRun()).toBe(true);
    expect(store.getState().beginRun()).toBe(false);
    expect(store.getState().isRunning).toBe(true);
    store.getState().finishRun(run("a", 1));
    expect(store.getState().isRunning).toBe(false);
    expect(store.getState().beginRun()).toBe(true);
  });

  it("selects the newest run and keeps history newest first", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().beginRun();
    store.getState().finishRun(run("a", 1));
    store.getState().beginRun();
    store.getState().finishRun(run("b", 2));
    expect(store.getState().runs.map((item) => item.id)).toEqual(["b", "a"]);
    expect(store.getState().selectedRunId).toBe("b");
    store.getState().selectRun("a");
    expect(store.getState().selectedRunId).toBe("a");
  });

  it("stores a run error and clears it on the next run", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().beginRun();
    store.getState().finishRun(null, { kind: "request", message: "offline" });
    expect(store.getState()).toMatchObject({
      isRunning: false,
      runError: { kind: "request", message: "offline" },
    });
    store.getState().beginRun();
    expect(store.getState().runError).toBeNull();
  });

  it("hydrates history without dropping a run finished before it landed", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().beginRun();
    store.getState().finishRun(run("new", 3));
    store.getState().hydrateRuns([run("new", 3), run("old", 2), run("older", 1)]);
    expect(store.getState().runs.map((item) => item.id)).toEqual(["new", "old", "older"]);
    expect(store.getState().selectedRunId).toBe("new");
  });

  it("selects the newest hydrated run when none is selected", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    store.getState().hydrateRuns([run("b", 2), run("a", 1)]);
    expect(store.getState().selectedRunId).toBe("b");
  });
});

describe("closed session state", () => {
  it("records the first closed reason and keeps it", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    expect(store.getState().closedReason).toBeNull();
    store.getState().markClosed("time_expired");
    store.getState().markClosed("submitted");
    expect(store.getState().closedReason).toBe("time_expired");
  });

  it("maps a response reason to a closed reason", () => {
    expect(toClosedReason("time_expired")).toBe("time_expired");
    expect(toClosedReason("submitted")).toBe("submitted");
    expect(toClosedReason(undefined)).toBe("submitted");
  });

  it("restores code from history as an unsaved edit", () => {
    const store = createWorkspaceStore({ code: "new", tokensUsed: 0 });
    store.getState().setCode("old");
    expect(store.getState()).toMatchObject({ code: "old", isDirty: true, saveState: "unsaved" });
  });

  it("registers and clears the autosave flush", async () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    let calls = 0;
    store.getState().setAutosaveFlush(async () => {
      calls += 1;
    });
    await store.getState().autosaveFlush?.();
    expect(calls).toBe(1);
    store.getState().setAutosaveFlush(null);
    expect(store.getState().autosaveFlush).toBeNull();
  });
});
describe("optimizer technique flags", () => {
  it("defaults to all four on and toggles one at a time", () => {
    const store = createWorkspaceStore({ code: "", tokensUsed: 0 });
    expect(store.getState().techniqueFlags).toEqual({
      stable_prefix: true,
      code_elision: true,
      rolling_summary: true,
      diff_context: true,
    });
    store.getState().setTechniqueFlag("code_elision", false);
    expect(store.getState().techniqueFlags).toMatchObject({ code_elision: false, stable_prefix: true });
  });

  it("starts from the environment defaults when given", () => {
    const store = createWorkspaceStore({
      code: "",
      tokensUsed: 0,
      techniqueFlags: { stable_prefix: true, code_elision: false, rolling_summary: false, diff_context: false },
    });
    expect(store.getState().techniqueFlags.code_elision).toBe(false);
  });
});
