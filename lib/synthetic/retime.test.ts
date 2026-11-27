import { describe, expect, it, vi } from "vitest";

// retime.ts imports the database module; the pure helpers need none of it.
vi.mock("@/lib/db", () => ({ db: {} }));

import { planRetime, retimeInstant } from "./retime";

const realStart = new Date("2026-11-27T10:00:00.000Z");
const newStart = new Date("2026-11-25T08:00:00.000Z");

describe("planRetime", () => {
  it("stretches a 40 s session to 14 minutes", () => {
    const plan = planRetime({
      realStart,
      realEnd: new Date(realStart.getTime() + 40_000),
      newStart,
      targetDurationMs: 14 * 60_000,
    });
    expect(plan.scale).toBeCloseTo(21, 5);
    expect(plan.newStart).toBe(newStart);
  });

  it("never shrinks a session that already ran longer than the target", () => {
    const plan = planRetime({
      realStart,
      realEnd: new Date(realStart.getTime() + 20 * 60_000),
      newStart,
      targetDurationMs: 60_000,
    });
    expect(plan.scale).toBe(1);
  });

  it("copes with a zero-length session", () => {
    const plan = planRetime({ realStart, realEnd: realStart, newStart, targetDurationMs: 1000 });
    expect(Number.isFinite(plan.scale)).toBe(true);
  });
});

describe("retimeInstant", () => {
  it("keeps the start and scales every offset from it", () => {
    const plan = { newStart, scale: 10 };
    expect(retimeInstant(realStart, realStart, plan).toISOString()).toBe(newStart.toISOString());
    const later = retimeInstant(new Date(realStart.getTime() + 5_000), realStart, plan);
    expect(later.getTime() - newStart.getTime()).toBe(50_000);
  });
});
