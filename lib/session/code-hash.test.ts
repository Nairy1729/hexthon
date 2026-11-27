import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isRunStale, sha256Hex } from "./code-hash";

describe("sha256Hex", () => {
  it("matches the server's SHA-256 hex of the same code", async () => {
    const code = "def add(a, b):\n    return a + b\n// ünïcode\n";
    const expected = createHash("sha256").update(code, "utf8").digest("hex");
    expect(await sha256Hex(code)).toBe(expected);
  });
});

describe("isRunStale", () => {
  it("is false only when the hashes match", () => {
    expect(isRunStale("a", "a")).toBe(false);
    expect(isRunStale("a", "b")).toBe(true);
  });

  it("is stale with no run or an unknown editor hash", () => {
    expect(isRunStale(null, "a")).toBe(true);
    expect(isRunStale("a", null)).toBe(true);
  });
});
