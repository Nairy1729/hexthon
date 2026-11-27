import { describe, expect, it } from "vitest";
import { steadyImprover } from "@/lib/scoring/__fixtures__";
import { buildReplay, extractCode, formatClock, frameAt, stepTime } from "./build";

const data = buildReplay(steadyImprover);

describe("buildReplay", () => {
  it("orders prompts, runs, phases and ticks by time and marks the defect", () => {
    const times = data.events.map((event) => event.tMs);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(data.injectionMs).toBe(300_000);
    expect(data.durationMs).toBe(480_000);
    expect(data.events.filter((event) => event.kind === "prompt")).toHaveLength(5);
    expect(data.events.filter((event) => event.kind === "run")).toHaveLength(6);
    expect(data.events.filter((event) => event.kind === "integrity").map((event) => event.kind === "integrity" && event.type)).toEqual([
      "paste",
      "tab_blur",
    ]);
  });

  it("builds a 20-event replay well inside 1 second and still marks the defect", () => {
    const base = steadyImprover;
    const start = performance.now();
    let built = buildReplay(base);
    for (let i = 0; i < 100; i += 1) built = buildReplay(base);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(built.events.length).toBeGreaterThanOrEqual(15);
    expect(built.injectionMs).not.toBeNull();
    const frame = frameAt(built, built.injectionMs ?? 0);
    expect(frame.phase).toBe("bug_injected");
    expect(frame.lastRun?.isBaseline).toBe(true);
  });

  it("puts a phase change after the run that caused it at the same instant", () => {
    const index = data.events.findIndex((event) => event.kind === "phase" && event.phase === "bug_injected");
    expect(data.events[index - 1]?.kind).toBe("run");
  });
});

describe("frameAt", () => {
  it("is empty before the first event", () => {
    const frame = frameAt(data, 0);
    expect(frame.phase).toBe("generating");
    expect(frame.transcript).toEqual([]);
    expect(frame.tokensUsed).toBe(0);
    expect(frame.lastRun).toBeNull();
  });

  it("reconstructs transcript, last run, tokens and phase at the injection", () => {
    const frame = frameAt(data, 300_000);
    expect(frame.phase).toBe("bug_injected");
    expect(frame.transcript).toHaveLength(3);
    expect(frame.lastRun?.isBaseline).toBe(true);
    expect(frame.lastRun?.passed).toBe(frame.lastRun ? frame.lastRun.total - 2 : 0);
    expect(frame.tokensUsed).toBe(650 + 850 + 850);
    expect(frame.code).toBe("code for run 4");
  });

  it("ends at submitted with every prompt", () => {
    const frame = frameAt(data, data.durationMs);
    expect(frame.phase).toBe("submitted");
    expect(frame.transcript).toHaveLength(5);
  });

  it("renders a 20-event session well inside 1 second", () => {
    const big = { ...data, events: Array.from({ length: 20 }, (_, i) => data.events[i % data.events.length]!) };
    const start = performance.now();
    for (let i = 0; i < 200; i += 1) frameAt(big, i * 2000);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("stepTime", () => {
  it("steps between event times and stays put at the ends", () => {
    expect(stepTime(data, 0, 1)).toBeGreaterThan(0);
    expect(stepTime(data, 90_000, -1)).toBeLessThan(90_000);
    expect(stepTime(data, 0, -1)).toBe(0);
    expect(stepTime(data, data.durationMs, 1)).toBe(data.durationMs);
  });
});

describe("helpers", () => {
  it("extracts the first fenced block", () => {
    expect(extractCode("x\n```python\na = 1\n```\ny")).toBe("a = 1");
    expect(extractCode("no code")).toBeNull();
  });
  it("formats the clock", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(754_000)).toBe("12:34");
    expect(formatClock(3_723_000)).toBe("1:02:03");
  });
});
