import { describe, expect, it } from "vitest";
import {
  buildHistory,
  countLineChanges,
  hasCode,
  promptPreview,
  runTone,
  type HistorySource,
} from "./history";

const at = (time: string) => new Date(`2026-11-27T${time}Z`);

const source: HistorySource = {
  startedAt: at("10:00:00"),
  turns: [
    {
      id: "t0",
      turnIndex: 0,
      prompt: "write it",
      codeSnapshot: "def a():\n    return 1\n",
      promptTokens: 900,
      completionTokens: 340,
      createdAt: at("10:01:05"),
    },
    {
      id: "t1",
      turnIndex: 1,
      prompt: "explain only",
      codeSnapshot: "",
      promptTokens: 1000,
      completionTokens: 100,
      createdAt: at("10:04:00"),
    },
  ],
  runs: [
    {
      id: "r1",
      status: "completed",
      passedCount: 1,
      totalCount: 8,
      durationMs: 412,
      code: "def a():\n    return 1\n",
      createdAt: at("10:02:00"),
    },
    {
      id: "r2",
      status: "running",
      passedCount: 0,
      totalCount: 0,
      durationMs: 0,
      code: "def a():\n    return 2\n",
      createdAt: at("10:03:00"),
    },
    {
      id: "r3",
      status: "failed",
      passedCount: 0,
      totalCount: 0,
      durationMs: 0,
      code: "",
      createdAt: at("10:03:30"),
    },
  ],
  events: [
    { id: "e0", type: "session_start", createdAt: at("10:00:00") },
    { id: "e1", type: "autosave", createdAt: at("10:00:30") },
    { id: "e2", type: "paste", createdAt: at("10:00:40") },
    { id: "e3", type: "tests_passed", createdAt: at("10:02:00") },
    { id: "e4", type: "submit", createdAt: at("10:05:00") },
  ],
};

describe("buildHistory", () => {
  const entries = buildHistory(source);

  it("lists newest first", () => {
    const times = entries.map((e) => new Date(e.at).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(entries[0]).toMatchObject({ kind: "phase", phase: "submitted" });
  });

  it("keeps prompts, finished runs, and phase changes only", () => {
    expect(entries.map((e) => e.id)).toEqual([
      "phase:e4",
      "prompt:t1",
      "run:r3",
      "phase:e3",
      "run:r1",
      "prompt:t0",
      "phase:e0",
    ]);
  });

  it("lists a phase change above the run that caused it when times tie", () => {
    const ids = entries.map((e) => e.id);
    expect(ids.indexOf("phase:e3")).toBeLessThan(ids.indexOf("run:r1"));
  });

  it("computes the offset since the session started", () => {
    expect(entries.find((e) => e.id === "prompt:t0")?.offsetSec).toBe(65);
    expect(entries.find((e) => e.id === "phase:e0")?.offsetSec).toBe(0);
  });

  it("builds prompt entries with tokens and code", () => {
    expect(entries.find((e) => e.id === "prompt:t0")).toMatchObject({
      kind: "prompt",
      preview: "write it",
      tokens: 1240,
      code: "def a():\n    return 1\n",
    });
    expect(entries.find((e) => e.id === "prompt:t1")).toMatchObject({ code: null });
  });

  it("numbers runs oldest first, counting unfinished ones", () => {
    expect(entries.find((e) => e.id === "run:r1")).toMatchObject({
      runNumber: 1,
      passedCount: 1,
      totalCount: 8,
      durationMs: 412,
    });
    expect(entries.find((e) => e.id === "run:r3")).toMatchObject({
      runNumber: 3,
      code: null,
    });
  });

  it("maps integrity events to phases and drops the rest", () => {
    const phases = entries.filter((e) => e.kind === "phase").map((e) => e.kind === "phase" && e.phase);
    expect(phases).toEqual(["submitted", "tests_passing", "generating"]);
  });

  it("returns an empty list for an empty session", () => {
    expect(
      buildHistory({ startedAt: null, turns: [], runs: [], events: [] }),
    ).toEqual([]);
  });
});

describe("hasCode", () => {
  it("is true only for prompts and runs that carry code", () => {
    const list = buildHistory(source);
    expect(list.filter(hasCode).map((e) => e.id)).toEqual(["run:r1", "prompt:t0"]);
  });
});

describe("promptPreview", () => {
  it("collapses whitespace and truncates at 120 characters", () => {
    expect(promptPreview("a\n\n  b")).toBe("a b");
    const long = "x".repeat(200);
    expect(promptPreview(long)).toBe(`${"x".repeat(120)}…`);
    expect(promptPreview("y".repeat(120))).toBe("y".repeat(120));
  });
});

describe("countLineChanges", () => {
  it("counts added and removed lines", () => {
    expect(countLineChanges("a\nb\nc\n", "a\nB\nc\nd\n")).toEqual({ added: 2, removed: 1 });
  });
  it("reports no changes for identical code", () => {
    expect(countLineChanges("a\nb\n", "a\nb\n")).toEqual({ added: 0, removed: 0 });
  });
  it("counts everything as added against empty code", () => {
    expect(countLineChanges("", "a\nb\n")).toEqual({ added: 2, removed: 0 });
  });
});

describe("runTone", () => {
  it("maps results to pass, partial, and fail", () => {
    expect(runTone({ status: "completed", passedCount: 8, totalCount: 8 })).toBe("pass");
    expect(runTone({ status: "completed", passedCount: 6, totalCount: 8 })).toBe("partial");
    expect(runTone({ status: "completed", passedCount: 0, totalCount: 8 })).toBe("fail");
    expect(runTone({ status: "failed", passedCount: 0, totalCount: 0 })).toBe("fail");
    expect(runTone({ status: "timed_out", passedCount: 0, totalCount: 8 })).toBe("fail");
  });
});
describe("buildHistory locks during debugging", () => {
  const injectedAt = at("10:06:00");
  const lockedSource: HistorySource = {
    startedAt: at("10:00:00"),
    turns: [
      { id: "t0", turnIndex: 0, prompt: "write it", codeSnapshot: "clean()", promptTokens: 1, completionTokens: 1, createdAt: at("10:01:00") },
      { id: "t1", turnIndex: 1, prompt: "fix the sort", codeSnapshot: "fixed()", promptTokens: 1, completionTokens: 1, createdAt: at("10:08:00") },
    ],
    runs: [
      { id: "r1", status: "completed", passedCount: 8, totalCount: 8, durationMs: 5, code: "clean()", createdAt: at("10:05:00") },
      { id: "r2", status: "completed", passedCount: 5, totalCount: 8, durationMs: 5, code: "mutated()", isInjectionBaseline: true, createdAt: injectedAt },
      { id: "r3", status: "completed", passedCount: 8, totalCount: 8, durationMs: 5, code: "fixed()", createdAt: at("10:09:00") },
    ],
    events: [
      { id: "e1", type: "bug_injected", createdAt: injectedAt },
      { id: "e2", type: "debug_started", createdAt: at("10:07:00") },
    ],
    lock: { phase: "debugging", cutoff: injectedAt },
  };
  const entry = (list: ReturnType<typeof buildHistory>, id: string) =>
    list.find((candidate) => candidate.id === id);

  it("withholds code from entries created before the injection", () => {
    const list = buildHistory(lockedSource);
    const prompt = entry(list, "prompt:t0");
    const run = entry(list, "run:r1");
    expect(prompt).toMatchObject({ locked: true, lockReason: "pre_injection", code: null });
    expect(run).toMatchObject({ locked: true, lockReason: "pre_injection", code: null });
    expect(JSON.stringify(list)).not.toContain("clean()");
    expect(hasCode(prompt!)).toBe(false);
  });

  it("keeps the baseline run and later entries unlocked", () => {
    const list = buildHistory(lockedSource);
    expect(entry(list, "run:r2")).toMatchObject({ locked: false, isBaseline: true, code: "mutated()" });
    expect(entry(list, "prompt:t1")).toMatchObject({ locked: false, code: "fixed()" });
    expect(entry(list, "run:r3")).toMatchObject({ locked: false, isBaseline: false });
  });

  it("shows debug_started as a debugging phase entry", () => {
    const phases = buildHistory(lockedSource).filter((e) => e.kind === "phase");
    expect(phases.map((e) => (e.kind === "phase" ? e.phase : null))).toEqual(["debugging", "bug_injected"]);
  });

  it("does not lock anything outside bug_injected and debugging", () => {
    const list = buildHistory({ ...lockedSource, lock: { phase: "submitted", cutoff: injectedAt } });
    expect(list.every((e) => e.kind === "phase" || !e.locked)).toBe(true);
    expect(entry(list, "prompt:t0")).toMatchObject({ code: "clean()" });
  });

  it("does not lock anything without a lock state", () => {
    const list = buildHistory({ ...lockedSource, lock: null });
    expect(entry(list, "run:r1")).toMatchObject({ locked: false, code: "clean()" });
  });
});