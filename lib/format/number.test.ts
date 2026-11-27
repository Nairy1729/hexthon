import { describe, expect, it } from "vitest";
import { formatCompact, formatDuration, formatInt, formatNumber, formatPct, formatTokens, formatUsd } from "./number";

describe("formatInt", () => {
  it("rounds and groups thousands", () => {
    expect(formatInt(1234.4)).toBe("1,234");
    expect(formatInt(1234.5)).toBe("1,235");
    expect(formatInt(0)).toBe("0");
    expect(formatInt(-0.2)).toBe("0");
    expect(formatInt(Number.NaN)).toBe("—");
  });
});

describe("formatNumber", () => {
  it("keeps at most the given decimals without trailing zeros", () => {
    expect(formatNumber(12.345)).toBe("12.3");
    expect(formatNumber(12)).toBe("12");
    expect(formatNumber(1234.56, 2)).toBe("1,234.56");
  });
});

describe("formatCompact", () => {
  it("abbreviates for axis ticks", () => {
    expect(formatCompact(999)).toBe("999");
    expect(formatCompact(1200)).toBe("1.2K");
    expect(formatCompact(25000)).toBe("25K");
    expect(formatCompact(1_500_000)).toBe("1.5M");
    expect(formatCompact(0)).toBe("0");
  });
});

describe("formatPct", () => {
  it("reads a value already in percent", () => {
    expect(formatPct(45.67)).toBe("45.7%");
    expect(formatPct(50, 0)).toBe("50%");
    expect(formatPct(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("formatUsd", () => {
  it("shows sub-cent costs with four digits", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.0021)).toBe("$0.0021");
    expect(formatUsd(0.5)).toBe("$0.50");
    expect(formatUsd(1234.5)).toBe("$1,234.50");
    expect(formatUsd(-0.5)).toBe("-$0.50");
  });
});

describe("formatTokens", () => {
  it("suffixes tok", () => {
    expect(formatTokens(1320)).toBe("1,320 tok");
  });
});

describe("formatDuration", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(45_900)).toBe("45s");
    expect(formatDuration(125_000)).toBe("2m 05s");
    expect(formatDuration(3_725_000)).toBe("1h 02m");
    expect(formatDuration(-5000)).toBe("0s");
  });
});
