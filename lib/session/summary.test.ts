import { describe, expect, it } from "vitest";
import {
  computeTimeUsedSec,
  formatDurationSec,
  pickBestRun,
  type RunBrief,
} from "./summary";

function run(
  runNumber: number,
  passedCount: number,
  at: string,
  status: RunBrief["status"] = "completed",
): RunBrief {
  return {
    id: `r${runNumber}`,
    runNumber,
    status,
    passedCount,
    totalCount: 8,
    durationMs: 100,
    createdAt: at,
  };
}

describe("pickBestRun", () => {
  it("returns null without runs", () => {
    expect(pickBestRun([])).toBeNull();
  });

  it("picks the highest passedCount", () => {
    const best = pickBestRun([
      run(1, 3, "2026-11-27T10:01:00Z"),
      run(2, 6, "2026-11-27T10:02:00Z"),
      run(3, 4, "2026-11-27T10:03:00Z"),
    ]);
    expect(best?.id).toBe("r2");
  });

  it("prefers the latest run on ties, whatever the input order", () => {
    const runs = [
      run(1, 6, "2026-11-27T10:01:00Z"),
      run(3, 6, "2026-11-27T10:03:00Z"),
      run(2, 6, "2026-11-27T10:02:00Z"),
    ];
    expect(pickBestRun(runs)?.id).toBe("r3");
    expect(pickBestRun([...runs].reverse())?.id).toBe("r3");
  });

  it("ignores runs that never finished", () => {
    const best = pickBestRun([
      run(1, 2, "2026-11-27T10:01:00Z"),
      run(2, 8, "2026-11-27T10:02:00Z", "running"),
      run(3, 8, "2026-11-27T10:03:00Z", "queued"),
    ]);
    expect(best?.id).toBe("r1");
  });
});

describe("computeTimeUsedSec", () => {
  const startedAt = new Date("2026-11-27T10:00:00Z");
  const deadlineAt = new Date("2026-11-27T10:30:00Z");

  it("uses submittedAt for a submitted session", () => {
    expect(
      computeTimeUsedSec({
        phase: "submitted",
        startedAt,
        submittedAt: new Date("2026-11-27T10:12:34Z"),
        deadlineAt,
        now: new Date("2026-11-27T11:00:00Z"),
      }),
    ).toBe(12 * 60 + 34);
  });

  it("caps an expired session at its deadline", () => {
    expect(
      computeTimeUsedSec({
        phase: "expired",
        startedAt,
        submittedAt: null,
        deadlineAt,
        now: new Date("2026-11-27T12:00:00Z"),
      }),
    ).toBe(30 * 60);
  });

  it("uses now for an active session before the deadline", () => {
    expect(
      computeTimeUsedSec({
        phase: "generating",
        startedAt,
        submittedAt: null,
        deadlineAt,
        now: new Date("2026-11-27T10:05:00Z"),
      }),
    ).toBe(300);
  });

  it("returns 0 without a start time", () => {
    expect(
      computeTimeUsedSec({
        phase: "generating",
        startedAt: null,
        submittedAt: null,
        deadlineAt,
        now: new Date(),
      }),
    ).toBe(0);
  });
});

describe("formatDurationSec", () => {
  it("formats mm:ss and h:mm:ss", () => {
    expect(formatDurationSec(0)).toBe("00:00");
    expect(formatDurationSec(754)).toBe("12:34");
    expect(formatDurationSec(3725)).toBe("1:02:05");
  });
});
