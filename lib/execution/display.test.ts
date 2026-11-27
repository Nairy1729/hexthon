import { describe, expect, it } from "vitest";
import {
  countLines,
  formatRelativeTime,
  formatRunOption,
  formatRunSummary,
  runTone,
  visibleStdout,
} from "./display";

const base = {
  status: "completed" as const,
  passedCount: 6,
  totalCount: 8,
  publicPassed: 3,
  publicTotal: 3,
  hiddenPassed: 3,
  hiddenTotal: 5,
  durationMs: 412,
};

describe("runTone", () => {
  it("is pass only when every test passes", () => {
    expect(runTone({ ...base, passedCount: 8 })).toBe("pass");
  });
  it("is partial when some pass", () => {
    expect(runTone(base)).toBe("partial");
  });
  it("is fail for zero passed or a program failure", () => {
    expect(runTone({ ...base, passedCount: 0 })).toBe("fail");
    expect(runTone({ ...base, status: "failed" })).toBe("fail");
  });
});

describe("formatRunSummary", () => {
  it("formats counts and duration", () => {
    expect(formatRunSummary(base)).toBe(
      "6 / 8 passed · public 3/3 · hidden 3/5 · 412 ms",
    );
  });
});

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-11-27T10:10:00Z");
  it("formats seconds, minutes, hours, and days", () => {
    expect(formatRelativeTime("2026-11-27T10:09:58Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-11-27T10:09:30Z", now)).toBe("30 sec ago");
    expect(formatRelativeTime("2026-11-27T10:08:00Z", now)).toBe("2 min ago");
    expect(formatRelativeTime("2026-11-27T07:10:00Z", now)).toBe("3 h ago");
    expect(formatRelativeTime("2026-11-25T10:10:00Z", now)).toBe("2 d ago");
  });
  it("never reports a negative age", () => {
    expect(formatRelativeTime("2026-11-27T10:11:00Z", now)).toBe("just now");
  });
  it("builds a history option label", () => {
    expect(
      formatRunOption({ ...base, runNumber: 3, createdAt: "2026-11-27T10:08:00Z" }, now),
    ).toBe("Run 3 · 6/8 · 2 min ago");
  });
});

describe("output helpers", () => {
  it("counts lines ignoring a trailing newline", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a\n")).toBe(1);
    expect(countLines("a\nb\nc")).toBe(3);
  });
  it("hides the harness result marker", () => {
    expect(visibleStdout("debug\n__VERDICT_RESULT__[1,2]\n")).toBe("debug");
    expect(visibleStdout("__VERDICT_RESULT__3\n")).toBe("");
  });
});
