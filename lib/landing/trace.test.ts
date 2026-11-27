import { describe, expect, it } from "vitest";
import { excerpt, loadTrace } from "./trace";

describe("loadTrace", () => {
  const trace = loadTrace();

  it("carries Priya's 8 tests and the baseline failures as names", () => {
    expect(trace.priya.tests).toHaveLength(8);
    const names = new Set(trace.priya.tests.map((test) => test.name));
    expect(trace.priya.baselineFailing.length).toBeGreaterThan(0);
    for (const name of trace.priya.baselineFailing) expect(names.has(name)).toBe(true);
  });

  it("scores Priya 94 and her components sum to the total", () => {
    expect(trace.priya.total).toBe(94);
    expect(trace.priya.components.map((c) => c.score)).toEqual([34, 10, 30, 20]);
    expect(trace.priya.components.reduce((sum, c) => sum + c.score, 0)).toBe(94);
  });

  it("scores Daniel 37 with 3 heuristic rows", () => {
    expect(trace.daniel.total).toBe(37);
    expect(trace.daniel.rows).toHaveLength(3);
  });
});

describe("excerpt", () => {
  it("cuts at a word and closes with an ellipsis", () => {
    expect(excerpt("alpha beta gamma delta", 14)).toBe("alpha beta\u2026");
    expect(excerpt("short", 14)).toBe("short");
  });
});
