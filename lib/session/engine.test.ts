import { describe, expect, it } from "vitest";
import {
  canTransition,
  createSessionEngine,
  InvalidTransition,
  isActivePhase,
  nextPhase,
  SessionClosed,
  SessionNotFound,
  type EngineSession,
  type EngineStore,
  type IntegrityType,
  type Phase,
  type SessionEvent,
  type TransitionRecord,
} from "./engine";

const PHASES: Phase[] = [
  "not_started",
  "generating",
  "tests_passing",
  "bug_injected",
  "debugging",
  "submitted",
  "expired",
];
const EVENTS: SessionEvent[] = [
  "all_tests_passed",
  "bug_injected",
  "debug_started",
  "submit",
  "expire",
];

const ACTIVE: Phase[] = ["generating", "tests_passing", "bug_injected", "debugging"];

/** Every allowed (from, event) pair and where it leads. */
const ALLOWED: Array<[Phase, SessionEvent, Phase]> = [
  ["generating", "all_tests_passed", "tests_passing"],
  ["tests_passing", "bug_injected", "bug_injected"],
  ["bug_injected", "debug_started", "debugging"],
  ...ACTIVE.map((phase): [Phase, SessionEvent, Phase] => [phase, "submit", "submitted"]),
  ...ACTIVE.map((phase): [Phase, SessionEvent, Phase] => [phase, "expire", "expired"]),
];

describe("transition table", () => {
  it("allows exactly the documented transitions", () => {
    for (const from of PHASES) {
      for (const event of EVENTS) {
        const expected = ALLOWED.some(([f, e]) => f === from && e === event);
        expect(canTransition(from, event), `${from} --${event}-->`).toBe(expected);
      }
    }
  });

  it("returns the target phase for every allowed transition", () => {
    for (const [from, event, to] of ALLOWED) {
      expect(nextPhase(from, event)).toBe(to);
    }
  });

  it("throws InvalidTransition with from and event for forbidden transitions", () => {
    const forbidden: Array<[Phase, SessionEvent]> = [
      ["generating", "bug_injected"],
      ["generating", "debug_started"],
      ["tests_passing", "all_tests_passed"],
      ["tests_passing", "debug_started"],
      ["bug_injected", "all_tests_passed"],
      ["debugging", "bug_injected"],
      ["submitted", "submit"],
      ["submitted", "expire"],
      ["expired", "submit"],
      ["expired", "all_tests_passed"],
      ["not_started", "submit"],
    ];
    for (const [from, event] of forbidden) {
      expect(() => nextPhase(from, event)).toThrow(InvalidTransition);
      try {
        nextPhase(from, event);
      } catch (error) {
        expect(error).toMatchObject({ from, event });
      }
    }
  });

  it("classifies active phases", () => {
    expect(PHASES.filter(isActivePhase)).toEqual(ACTIVE);
  });
});

/** In-memory store with the same compare-and-swap semantics as the SQL guard. */
function fakeStore(initial: Partial<EngineSession> = {}) {
  const session: EngineSession = {
    id: "s1",
    phase: "generating",
    startedAt: new Date("2026-11-27T10:00:00Z"),
    deadlineAt: new Date("2026-11-27T11:00:00Z"),
    submittedAt: null,
    debugStartedAt: null,
    debugResolvedAt: null,
    ...initial,
  };
  const events: Array<{ type: IntegrityType; metadata: unknown }> = [];
  const applied: TransitionRecord[] = [];
  let guardFailures = 0;
  let staleLoads: Phase[] = [];

  const store: EngineStore = {
    async load(id) {
      if (id !== session.id) return null;
      await Promise.resolve();
      const stale = staleLoads.shift();
      return stale ? { ...session, phase: stale } : { ...session };
    },
    async applyTransition(record) {
      await Promise.resolve();
      // WHERE phase = from
      if (session.phase !== record.from) {
        guardFailures += 1;
        return null;
      }
      session.phase = record.to;
      if (record.to === "submitted") session.submittedAt = record.now;
      if (record.to === "debugging") session.debugStartedAt = record.now;
      if (record.integrityType) {
        events.push({ type: record.integrityType, metadata: record.metadata });
      }
      for (const extra of record.options?.extraEvents ?? []) {
        events.push({ type: extra.type, metadata: extra.metadata });
      }
      applied.push(record);
      return { ...session };
    },
  };
  return {
    store,
    session,
    events,
    applied,
    guardFailures: () => guardFailures,
    /** The next loads report these phases, as a stale read would. */
    serveStale: (...phases: Phase[]) => {
      staleLoads = phases;
    },
  };
}

const NOW = new Date("2026-11-27T10:30:00Z");

describe("transition", () => {
  it("moves the phase and records the matching IntegrityEvent", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, () => NOW);
    const updated = await engine.transition("s1", "all_tests_passed", { runId: "r1" });
    expect(updated.phase).toBe("tests_passing");
    expect(fake.events).toEqual([{ type: "tests_passed", metadata: { runId: "r1" } }]);
  });

  it("records submit with metadata and sets submittedAt", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, () => NOW);
    const updated = await engine.transition("s1", "submit", {
      finalRunId: "r2",
      bestRunId: "r1",
    });
    expect(updated.phase).toBe("submitted");
    expect(updated.submittedAt).toEqual(NOW);
    expect(fake.events).toEqual([
      { type: "submit", metadata: { finalRunId: "r2", bestRunId: "r1" } },
    ]);
  });

  it("records expire as time_expired", async () => {
    const fake = fakeStore({ phase: "debugging" });
    const engine = createSessionEngine(fake.store, () => NOW);
    expect((await engine.transition("s1", "expire")).phase).toBe("expired");
    expect(fake.events.map((e) => e.type)).toEqual(["time_expired"]);
  });

  it("records bug_injected and debug_started, and stamps debugStartedAt", async () => {
    const fake = fakeStore({ phase: "tests_passing" });
    const engine = createSessionEngine(fake.store, () => NOW);
    await engine.transition("s1", "bug_injected");
    await engine.transition("s1", "debug_started");
    expect(fake.session.phase).toBe("debugging");
    expect(fake.events.map((e) => e.type)).toEqual(["bug_injected", "debug_started"]);
    expect(fake.session.debugStartedAt).toEqual(NOW);
  });

  it("records extra events in the same transition as submit", async () => {
    const fake = fakeStore({ phase: "debugging" });
    const engine = createSessionEngine(fake.store, () => NOW);
    await engine.transition("s1", "submit", {}, {
      extraEvents: [{ type: "resubmit", metadata: { debugResolved: false } }],
    });
    expect(fake.events.map((e) => e.type)).toEqual(["submit", "resubmit"]);
  });

  it("does not repeat debug_started when the session is already debugging", async () => {
    const fake = fakeStore({ phase: "debugging" });
    const engine = createSessionEngine(fake.store, () => NOW);
    await engine.transition("s1", "debug_started");
    expect(fake.events).toEqual([]);
  });

  it("throws InvalidTransition for a forbidden event and writes nothing", async () => {
    const fake = fakeStore({ phase: "generating" });
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.transition("s1", "bug_injected")).rejects.toBeInstanceOf(
      InvalidTransition,
    );
    expect(fake.events).toEqual([]);
    expect(fake.session.phase).toBe("generating");
  });

  it("does not reopen a closed session", async () => {
    const fake = fakeStore({ phase: "submitted" });
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.transition("s1", "expire")).rejects.toBeInstanceOf(InvalidTransition);
    await expect(engine.transition("s1", "all_tests_passed")).rejects.toBeInstanceOf(
      InvalidTransition,
    );
  });

  it("throws SessionNotFound for an unknown session", async () => {
    const engine = createSessionEngine(fakeStore().store, () => NOW);
    await expect(engine.transition("nope", "submit")).rejects.toBeInstanceOf(SessionNotFound);
  });

  it("is idempotent: repeating an event that already happened is a no-op", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, () => NOW);
    await engine.transition("s1", "submit");
    const again = await engine.transition("s1", "submit");
    expect(again.phase).toBe("submitted");
    expect(fake.events).toHaveLength(1);
    expect(fake.applied).toHaveLength(1);
  });

  it("is idempotent under a double click: two concurrent submits write one event", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, () => NOW);
    const [a, b] = await Promise.all([
      engine.transition("s1", "submit", { n: 1 }),
      engine.transition("s1", "submit", { n: 2 }),
    ]);
    expect(a.phase).toBe("submitted");
    expect(b.phase).toBe("submitted");
    expect(fake.events).toHaveLength(1);
    // Both read "generating"; the WHERE phase guard rejected the second write.
    expect(fake.guardFailures()).toBe(1);
  });

  it("re-evaluates after the guard fails on a stale read", async () => {
    const fake = fakeStore({ phase: "submitted" });
    // The first load wrongly reports "generating", as a stale replica would.
    fake.serveStale("generating");
    const engine = createSessionEngine(fake.store, () => NOW);
    const result = await engine.transition("s1", "submit");
    expect(result.phase).toBe("submitted");
    expect(fake.guardFailures()).toBe(1);
    expect(fake.events).toEqual([]);
  });

  it("reports InvalidTransition when the guard fails and the new phase forbids the event", async () => {
    const fake = fakeStore({ phase: "expired" });
    fake.serveStale("generating");
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.transition("s1", "submit")).rejects.toBeInstanceOf(InvalidTransition);
    expect(fake.events).toEqual([]);
  });
});

describe("onClosed hook", () => {
  it("fires after submit and after expire, with the closing phase", async () => {
    const closed: Array<[string, string]> = [];
    const hooks = { onClosed: (id: string, phase: string) => closed.push([id, phase]) };
    const submit = createSessionEngine(fakeStore().store, () => NOW, hooks);
    await submit.transition("s1", "submit");
    const expire = createSessionEngine(fakeStore({ phase: "debugging" }).store, () => NOW, hooks);
    await expire.transition("s1", "expire");
    expect(closed).toEqual([
      ["s1", "submitted"],
      ["s1", "expired"],
    ]);
  });

  it("does not fire for other transitions or for an idempotent repeat", async () => {
    const closed: string[] = [];
    const hooks = { onClosed: (id: string) => closed.push(id) };
    const engine = createSessionEngine(fakeStore().store, () => NOW, hooks);
    await engine.transition("s1", "all_tests_passed");
    const repeat = createSessionEngine(fakeStore({ phase: "submitted" }).store, () => NOW, hooks);
    await repeat.transition("s1", "submit");
    expect(closed).toEqual([]);
  });

  it("does not fail the transition when the hook throws", async () => {
    const engine = createSessionEngine(fakeStore().store, () => NOW, {
      onClosed: () => {
        throw new Error("boom");
      },
    });
    const originalError = console.error;
    console.error = () => undefined;
    try {
      expect((await engine.transition("s1", "submit")).phase).toBe("submitted");
    } finally {
      console.error = originalError;
    }
  });
});

describe("assertSessionActive grace window", () => {
  const deadline = new Date("2026-11-27T11:00:00Z");
  const at = (offsetMs: number) => () => new Date(deadline.getTime() + offsetMs);

  it("accepts a write 1.5 s past the deadline with a 2 s grace and does not expire", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, at(1500));
    await expect(engine.assertSessionActive("s1", { graceMs: 2000 })).resolves.toMatchObject({
      phase: "generating",
    });
    expect(fake.events).toEqual([]);
  });

  it("still accepts it after another request already expired the session", async () => {
    const engine = createSessionEngine(fakeStore({ phase: "expired" }).store, at(1500));
    await expect(engine.assertSessionActive("s1", { graceMs: 2000 })).resolves.toMatchObject({
      phase: "expired",
    });
  });

  it("rejects a write 2.5 s past the deadline and expires the session", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, at(2500));
    await expect(engine.assertSessionActive("s1", { graceMs: 2000 })).rejects.toMatchObject({
      reason: "time_expired",
    });
    expect(fake.events.map((e) => e.type)).toEqual(["time_expired"]);
  });

  it("never gives a submitted session a grace window", async () => {
    const engine = createSessionEngine(fakeStore({ phase: "submitted" }).store, at(500));
    await expect(engine.assertSessionActive("s1", { graceMs: 2000 })).rejects.toMatchObject({
      reason: "submitted",
    });
  });

  it("keeps strict enforcement without a grace option", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, at(500));
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      reason: "time_expired",
    });
  });
});

describe("assertSessionActive", () => {
  it("returns an active session before its deadline", async () => {
    const fake = fakeStore();
    const engine = createSessionEngine(fake.store, () => NOW);
    const session = await engine.assertSessionActive("s1");
    expect(session.phase).toBe("generating");
    expect(fake.events).toEqual([]);
  });

  it("throws SessionClosed for a submitted session", async () => {
    const engine = createSessionEngine(fakeStore({ phase: "submitted" }).store, () => NOW);
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      name: "SessionClosed",
      reason: "submitted",
      phase: "submitted",
    });
  });

  it("throws SessionClosed time_expired for an expired session", async () => {
    const engine = createSessionEngine(fakeStore({ phase: "expired" }).store, () => NOW);
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      reason: "time_expired",
      phase: "expired",
    });
  });

  it("expires a past-deadline session, records time_expired once, and throws", async () => {
    const fake = fakeStore({
      phase: "tests_passing",
      deadlineAt: new Date("2026-11-27T10:29:59Z"),
    });
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.assertSessionActive("s1")).rejects.toBeInstanceOf(SessionClosed);
    expect(fake.session.phase).toBe("expired");
    expect(fake.events.map((e) => e.type)).toEqual(["time_expired"]);
    expect(fake.events[0]?.metadata).toEqual({ deadlineAt: "2026-11-27T10:29:59.000Z" });

    // A second call sees the closed phase and writes nothing more.
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      reason: "time_expired",
    });
    expect(fake.events).toHaveLength(1);
  });

  it("expires once when two requests hit the deadline together", async () => {
    const fake = fakeStore({ deadlineAt: new Date("2026-11-27T10:00:01Z") });
    const engine = createSessionEngine(fake.store, () => NOW);
    const results = await Promise.allSettled([
      engine.assertSessionActive("s1"),
      engine.assertSessionActive("s1"),
    ]);
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    expect(fake.events.filter((e) => e.type === "time_expired")).toHaveLength(1);
  });

  it("does not expire when the deadline is exactly now", async () => {
    const fake = fakeStore({ deadlineAt: NOW });
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.assertSessionActive("s1")).resolves.toMatchObject({ phase: "generating" });
  });

  it("reports submitted when the session is submitted while expiring", async () => {
    const fake = fakeStore({
      phase: "submitted",
      deadlineAt: new Date("2026-11-27T10:00:01Z"),
    });
    // The load that decided to expire saw an active phase.
    fake.serveStale("generating");
    const engine = createSessionEngine(fake.store, () => NOW);
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      reason: "submitted",
      phase: "submitted",
    });
    expect(fake.events).toEqual([]);
  });

  it("treats a session that was never started as closed", async () => {
    const engine = createSessionEngine(fakeStore({ phase: "not_started" }).store, () => NOW);
    await expect(engine.assertSessionActive("s1")).rejects.toMatchObject({
      reason: "not_started",
    });
  });

  it("throws SessionNotFound for an unknown session", async () => {
    const engine = createSessionEngine(fakeStore().store, () => NOW);
    await expect(engine.assertSessionActive("nope")).rejects.toBeInstanceOf(SessionNotFound);
  });
});

describe("startDebuggingIfNeeded", () => {
  it("moves bug_injected to debugging and leaves other phases alone", async () => {
    const fake = fakeStore({ phase: "bug_injected" });
    const engine = createSessionEngine(fake.store, () => NOW);
    const session = await engine.assertSessionActive("s1");
    expect((await engine.startDebuggingIfNeeded(session)).phase).toBe("debugging");

    const other = fakeStore({ phase: "tests_passing" });
    const otherEngine = createSessionEngine(other.store, () => NOW);
    const active = await otherEngine.assertSessionActive("s1");
    expect((await otherEngine.startDebuggingIfNeeded(active)).phase).toBe("tests_passing");
    expect(other.applied).toEqual([]);
  });
});
