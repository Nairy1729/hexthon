import { describe, expect, it } from "vitest";
import {
  budgetPercent,
  budgetTone,
  countdownTone,
  formatCountdown,
  formatInt,
  isFlushDue,
} from "./display";

describe("formatCountdown", () => {
  it("formats mm:ss", () => {
    expect(formatCountdown(25 * 60_000)).toBe("25:00");
    expect(formatCountdown(61_000)).toBe("01:01");
    expect(formatCountdown(9_000)).toBe("00:09");
  });

  it("rounds partial seconds up and clamps at zero", () => {
    expect(formatCountdown(59_001)).toBe("01:00");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-5_000)).toBe("00:00");
  });

  it("does not cap minutes at 59", () => {
    expect(formatCountdown(125 * 60_000)).toBe("125:00");
  });
});

describe("countdownTone", () => {
  it("is neutral at 5 minutes and above", () => {
    expect(countdownTone(5 * 60_000)).toBe("neutral");
  });

  it("is amber under 5 minutes and red under 1 minute", () => {
    expect(countdownTone(5 * 60_000 - 1)).toBe("amber");
    expect(countdownTone(60_000)).toBe("amber");
    expect(countdownTone(59_999)).toBe("red");
    expect(countdownTone(0)).toBe("red");
  });
});

describe("budgetTone", () => {
  it("is neutral under 50%", () => {
    expect(budgetTone(0, 12_000)).toBe("neutral");
    expect(budgetTone(5_999, 12_000)).toBe("neutral");
  });

  it("is amber from 50% to 89%", () => {
    expect(budgetTone(6_000, 12_000)).toBe("amber");
    expect(budgetTone(10_799, 12_000)).toBe("amber");
  });

  it("is red from 90%", () => {
    expect(budgetTone(10_800, 12_000)).toBe("red");
    expect(budgetTone(12_000, 12_000)).toBe("red");
    expect(budgetTone(13_000, 12_000)).toBe("red");
  });
});

describe("budgetPercent and formatInt", () => {
  it("clamps the percent to 0-100", () => {
    expect(budgetPercent(3_000, 12_000)).toBe(25);
    expect(budgetPercent(20_000, 12_000)).toBe(100);
    expect(budgetPercent(-1, 12_000)).toBe(0);
  });

  it("groups thousands with commas", () => {
    expect(formatInt(4210)).toBe("4,210");
  });
});

describe("isFlushDue", () => {
  it("is due at 3 s and below, not above", () => {
    expect(isFlushDue(3001)).toBe(false);
    expect(isFlushDue(3000)).toBe(true);
    expect(isFlushDue(0)).toBe(true);
    expect(isFlushDue(-5)).toBe(true);
  });
});
