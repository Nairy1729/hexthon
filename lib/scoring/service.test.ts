import { describe, expect, it, vi } from "vitest";
import { SessionNotFound } from "@/lib/session/engine";
import { neverDebugged, steadyImprover } from "./__fixtures__";
import { HIDDEN_NAMES } from "./__fixtures__/build";
import { heuristicGrader } from "./grader";
import { buildRedactionContext } from "./redact";
import {
  OverrideRejected,
  ScorecardNotFound,
  SessionNotClosed,
  createScoringService,
  emptyBreakdown,
  type ScoreStore,
} from "./service";
import type { GraderResult, GraderUsage, ScoringInput } from "./types";
import type { ScorecardRecord } from "./view";

function memoryStore(input: ScoringInput | null) {
  let record: ScorecardRecord | null = null;
  const usage: Array<{ sessionId: string; usage: GraderUsage }> = [];
  const empty = emptyBreakdown();
  const store: ScoreStore = {
    loadInput: async () => input,
    getRecord: async () => record,
    upsertPending: async (sessionId) => {
      record = {
        ...(record ?? {
          id: "card-1",
          sessionId,
          total: 0,
          promptQuality: 0,
          promptImprovement: 0,
          testCases: 0,
          debugTestCases: 0,
          breakdown: empty.breakdown,
          tokenEfficiency: empty.tokenEfficiency,
          graderMode: null,
          computedAt: null,
          version: 1,
          evaluatorNote: null,
          overrides: [],
          totalOverridden: null,
        }),
        status: "pending",
        error: null,
      };
      return record;
    },
    saveCompleted: async (_sessionId, write) => {
      if (!record) throw new Error("no row");
      record = {
        ...record,
        status: "completed",
        total: write.breakdown.total,
        promptQuality: write.breakdown.components[0]?.score ?? 0,
        promptImprovement: write.breakdown.components[1]?.score ?? 0,
        testCases: write.breakdown.components[2]?.score ?? 0,
        debugTestCases: write.breakdown.components[3]?.score ?? 0,
        breakdown: write.breakdown,
        tokenEfficiency: write.breakdown.tokenEfficiency,
        graderMode: write.graderMode,
        computedAt: write.computedAt,
        version: write.version,
        overrides: write.overrides,
        totalOverridden: write.totalOverridden,
        error: null,
      };
      return record;
    },
    saveFailed: async (_sessionId, error) => {
      if (!record) throw new Error("no row");
      record = { ...record, status: "failed", error };
      return record;
    },
    recordGradeUsage: async (sessionId, entry) => {
      usage.push({ sessionId, usage: entry });
    },
    saveOverrides: async (_sessionId, overrides, totalOverridden) => {
      if (!record) return null;
      record = { ...record, overrides, totalOverridden };
      return record;
    },
    saveNote: async (_sessionId, note) => {
      if (!record) return null;
      record = { ...record, evaluatorNote: note };
      return record;
    },
  };
  return { store, usage, read: () => record };
}

const direct = <T>(_id: string, fn: () => Promise<T>) => fn();
const quiet = () => undefined;

describe("scoreSession", () => {
  it("scores a closed session and stores a completed scorecard", async () => {
    const { store, read } = memoryStore(steadyImprover);
    const service = createScoringService(store, { lock: direct, log: quiet });
    const record = await service.scoreSession(steadyImprover.session.id);
    expect(record.status).toBe("completed");
    expect(record.total).toBe(79);
    expect(record.graderMode).toBe("heuristic_fallback");
    expect(record.version).toBe(1);
    expect(record.computedAt).toBeInstanceOf(Date);
    expect(record.breakdown.components).toHaveLength(4);
    expect(read()?.status).toBe("completed");
  });

  it("returns a completed scorecard unchanged unless forced", async () => {
    const { store } = memoryStore(steadyImprover);
    const grade = vi.fn(async (input: ScoringInput) => heuristicGrader(input));
    const service = createScoringService(store, { lock: direct, log: quiet, grade });
    await service.scoreSession("s");
    await service.scoreSession("s");
    expect(grade).toHaveBeenCalledTimes(1);
    const forced = await service.scoreSession("s", { force: true });
    expect(grade).toHaveBeenCalledTimes(2);
    expect(forced.version).toBe(2);
    expect((await service.scoreSession("s", { force: true })).version).toBe(3);
  });

  it("joins a call that arrives while another is running", async () => {
    const { store } = memoryStore(steadyImprover);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const grade = vi.fn(async (input: ScoringInput) => {
      await gate;
      return heuristicGrader(input);
    });
    const service = createScoringService(store, { lock: direct, log: quiet, grade });
    const first = service.scoreSession("s");
    const second = service.scoreSession("s");
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(grade).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
  });

  it("recomputes a forced call that arrives while another is running", async () => {
    // Regression: a background score started at expiry read the session while
    // its timestamps were being rewritten, and the forced rescore joined it.
    const { store } = memoryStore(steadyImprover);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const grade = vi.fn(async (input: ScoringInput) => {
      await gate;
      return heuristicGrader(input);
    });
    const service = createScoringService(store, { lock: direct, log: quiet, grade });
    const background = service.scoreSession("s");
    const forced = service.scoreSession("s", { force: true });
    release();
    const [a, b] = await Promise.all([background, forced]);
    expect(grade).toHaveBeenCalledTimes(2);
    expect(b.version).toBe(a.version + 1);
  });

  it("runs the work inside the per-session lock", async () => {
    const { store } = memoryStore(steadyImprover);
    const locked: string[] = [];
    const service = createScoringService(store, {
      lock: async (id, fn) => {
        locked.push(id);
        return fn();
      },
      log: quiet,
    });
    await service.scoreSession("session-fixture");
    expect(locked).toEqual(["session-fixture"]);
  });

  it("records a grading call as a non-billable ledger row", async () => {
    const { store, usage } = memoryStore(steadyImprover);
    const grade = async (input: ScoringInput): Promise<GraderResult> => ({
      ...heuristicGrader(input),
      mode: "llm",
      usage: { provider: "openai", model: "gpt-x", promptTokens: 1200, completionTokens: 180, costUsd: 0.0021 },
    });
    const service = createScoringService(store, { lock: direct, log: quiet, grade });
    const record = await service.scoreSession("s");
    expect(record.graderMode).toBe("llm");
    expect(usage).toHaveLength(1);
    expect(usage[0]?.usage.promptTokens).toBe(1200);
  });

  it("stores a failure on the row and returns it instead of throwing", async () => {
    const { store, read } = memoryStore(steadyImprover);
    const log = vi.fn();
    const service = createScoringService(store, {
      lock: direct,
      log,
      grade: async () => {
        throw new Error("grader exploded");
      },
    });
    const record = await service.scoreSession("s");
    expect(record.status).toBe("failed");
    expect(record.error).toBe("grader exploded");
    expect(read()?.status).toBe("failed");
    expect(log).toHaveBeenCalled();
    // A forced retry recovers.
    const retry = createScoringService(store, { lock: direct, log: quiet });
    expect((await retry.scoreSession("s", { force: true })).status).toBe("completed");
  });

  it("throws for an unknown session and for an open one", async () => {
    const missing = createScoringService(memoryStore(null).store, { lock: direct, log: quiet });
    await expect(missing.scoreSession("nope")).rejects.toBeInstanceOf(SessionNotFound);
    const open: ScoringInput = { ...neverDebugged, session: { ...neverDebugged.session, phase: "generating" } };
    const service = createScoringService(memoryStore(open).store, { lock: direct, log: quiet });
    await expect(service.scoreSession("s")).rejects.toBeInstanceOf(SessionNotClosed);
  });

  it("scores an expired session", async () => {
    const expired: ScoringInput = { ...neverDebugged, session: { ...neverDebugged.session, phase: "expired" } };
    const service = createScoringService(memoryStore(expired).store, { lock: direct, log: quiet });
    expect((await service.scoreSession("s")).status).toBe("completed");
  });

  it("scoreInBackground never throws", async () => {
    const log = vi.fn();
    const service = createScoringService(memoryStore(null).store, { lock: direct, log });
    service.scoreInBackground("nope");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(log).toHaveBeenCalled();
  });
});

describe("reading a scorecard", () => {
  it("returns null before a row exists and a redacted DTO for a candidate", async () => {
    const { store } = memoryStore(steadyImprover);
    const service = createScoringService(store, { lock: direct, log: quiet });
    expect(await service.getScorecardDto("s", "evaluator")).toBeNull();
    await service.scoreSession("s");
    const context = buildRedactionContext(steadyImprover);
    const candidate = await service.getScorecardDto("s", "candidate", async () => context);
    const evaluator = await service.getScorecardDto("s", "evaluator");
    for (const name of HIDDEN_NAMES) expect(JSON.stringify(candidate)).not.toContain(name);
    expect(JSON.stringify(evaluator)).toContain("keyword");
    expect(candidate?.total).toBe(evaluator?.total);
    expect(typeof candidate?.computedAt).toBe("string");
  });

  it("builds a view only for a completed scorecard", async () => {
    const { store } = memoryStore(steadyImprover);
    const service = createScoringService(store, { lock: direct, log: quiet });
    expect(await service.getScorecardView("s", "evaluator")).toBeNull();
    await service.scoreSession("s");
    const view = await service.getScorecardView("s", "evaluator");
    expect(view?.evaluator?.defect).not.toBeNull();
    expect((await service.getScorecardView("s", "candidate"))?.evaluator).toBeUndefined();
  });

  it("saves an evaluator note, and rejects one for a session without a scorecard", async () => {
    const { store } = memoryStore(steadyImprover);
    const service = createScoringService(store, { lock: direct, log: quiet });
    await expect(service.saveEvaluatorNote("s", "x")).rejects.toBeInstanceOf(ScorecardNotFound);
    await service.scoreSession("s");
    expect((await service.saveEvaluatorNote("s", "Strong")).evaluatorNote).toBe("Strong");
  });
});

describe("overrides", () => {
  const evaluator = (value: number, reason = "Fixed the defect by hand in the editor.") => ({
    component: "debug_test_cases" as const,
    value,
    reason,
    persona: "evaluator",
  });

  it("applies on top of the computed score, which stays as it was", async () => {
    const { store } = memoryStore(neverDebugged);
    const service = createScoringService(store, { lock: direct, log: quiet });
    const computed = await service.scoreSession("s");
    const debug = computed.breakdown.components.find((item) => item.key === "debug_test_cases");
    const saved = await service.overrideScore("s", evaluator(15));
    expect(saved.overrides).toHaveLength(1);
    expect(saved.overrides[0]).toMatchObject({ original: debug?.score, value: 15, persona: "evaluator" });
    expect(saved.totalOverridden).toBe(computed.total - (debug?.score ?? 0) + 15);
    // The stored computed numbers are untouched.
    expect(saved.total).toBe(computed.total);
    expect(saved.breakdown).toEqual(computed.breakdown);
  });

  it("survives a recompute and refreshes the original", async () => {
    const { store } = memoryStore(neverDebugged);
    const service = createScoringService(store, { lock: direct, log: quiet });
    const first = await service.scoreSession("s");
    await service.overrideScore("s", evaluator(15));
    const again = await service.scoreSession("s", { force: true });
    expect(again.version).toBe(first.version + 1);
    expect(again.overrides).toHaveLength(1);
    expect(again.overrides[0]?.value).toBe(15);
    expect(again.totalOverridden).toBe(again.total - (again.overrides[0]?.original ?? 0) + 15);
  });

  it("clears an override and the overridden total with it", async () => {
    const { store } = memoryStore(neverDebugged);
    const service = createScoringService(store, { lock: direct, log: quiet });
    await service.scoreSession("s");
    await service.overrideScore("s", evaluator(15));
    const cleared = await service.clearOverride("s", "debug_test_cases");
    expect(cleared.overrides).toEqual([]);
    expect(cleared.totalOverridden).toBeNull();
  });

  it("refuses a value above the max, a short reason, and a missing scorecard", async () => {
    const { store } = memoryStore(neverDebugged);
    const service = createScoringService(store, { lock: direct, log: quiet });
    await expect(service.overrideScore("s", evaluator(15))).rejects.toBeInstanceOf(ScorecardNotFound);
    await service.scoreSession("s");
    await expect(service.overrideScore("s", evaluator(21))).rejects.toThrow("0 to 20");
    await expect(service.overrideScore("s", evaluator(10, "short"))).rejects.toBeInstanceOf(OverrideRejected);
  });

  it("is not shown to a candidate", async () => {
    const { store } = memoryStore(neverDebugged);
    const service = createScoringService(store, { lock: direct, log: quiet });
    await service.scoreSession("s");
    await service.overrideScore("s", evaluator(15));
    const view = await service.getScorecardView("s", "candidate");
    expect(view?.scorecard.overrides).toEqual([]);
    expect(view?.scorecard.totalOverridden).toBeNull();
    const evaluatorView = await service.getScorecardView("s", "evaluator");
    expect(evaluatorView?.scorecard.overrides).toHaveLength(1);
  });
});