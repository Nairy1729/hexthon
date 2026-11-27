import { describe, expect, it } from "vitest";
import { DURATION_S, FINAL_T, frameAt, typedChars, type TimelineShape } from "./timeline";

const shape: TimelineShape = {
  testCount: 8,
  failing: [4, 7],
  tokensAfterTurn: [1076, 2473],
  componentCount: 4,
  codeLines: 8,
  promptChars: [84, 64],
};

describe("frameAt", () => {
  it("types at 28 characters per second", () => {
    expect(typedChars(0.3 + 1, 0.3, 84)).toBe(28);
    expect(typedChars(100, 0.3, 84)).toBe(84);
  });

  it("flips the baseline failures to fail, then back to pass", () => {
    expect(frameAt(5.0, shape).rows.every((row) => row === "idle")).toBe(true);
    expect(frameAt(7.0, shape).rows.every((row) => row === "pass")).toBe(true);
    const broken = frameAt(8.5, shape);
    expect(broken.rows.filter((row) => row === "fail")).toHaveLength(2);
    expect(broken.phase).toBe("debugging");
    expect(frameAt(FINAL_T, shape).rows.every((row) => row === "pass")).toBe(true);
  });

  it("settles on the scorecard at the final frame and fades at the loop end", () => {
    const last = frameAt(FINAL_T, shape);
    expect(last.phase).toBe("submitted");
    expect(last.ring).toBe(1);
    expect(last.bars.every((bar) => bar === 1)).toBe(true);
    expect(last.tokens).toBe(2473);
    expect(last.evidence).toBe(true);
    expect(last.opacity).toBe(1);
    expect(frameAt(DURATION_S - 0.1, shape).opacity).toBeLessThan(0.5);
  });
});
