import { describe, expect, it } from "vitest";
import { formatUsd, formatUtc, percentOf, toneForPercent } from "./display";

describe("toneForPercent", () => {
  it("uses 75 and 50 as the cut points", () => {
    expect(toneForPercent(100)).toBe("pass");
    expect(toneForPercent(75)).toBe("pass");
    expect(toneForPercent(74)).toBe("warn");
    expect(toneForPercent(50)).toBe("warn");
    expect(toneForPercent(49)).toBe("fail");
    expect(toneForPercent(0)).toBe("fail");
  });
});

describe("percentOf", () => {
  it("rounds and survives a zero max", () => {
    expect(percentOf(26, 30)).toBe(87);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe("formatUsd", () => {
  it("shows small costs with four digits", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.0021)).toBe("$0.0021");
    expect(formatUsd(1.5)).toBe("$1.50");
  });
});

describe("formatUtc", () => {
  it("formats an ISO timestamp deterministically", () => {
    expect(formatUtc("2026-03-02T09:08:00.000Z")).toBe("2026-03-02 09:08 UTC");
  });
});