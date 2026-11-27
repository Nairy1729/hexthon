import { describe, expect, it } from "vitest";
import { generateShareToken, isShareActive, isWellFormedToken, shareExpiry, shareUrl } from "./token";

describe("share tokens", () => {
  it("are 32 random bytes as 43 base64url characters, and differ every time", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(Buffer.from(a, "base64url")).toHaveLength(32);
  });

  it("expire seven days after creation", () => {
    const now = new Date("2026-11-28T10:00:00Z");
    expect(shareExpiry(now).toISOString()).toBe("2026-12-05T10:00:00.000Z");
  });

  it("are active only before the expiry", () => {
    const now = new Date("2026-11-28T10:00:00Z");
    expect(isShareActive(shareExpiry(now), now)).toBe(true);
    expect(isShareActive(new Date("2026-11-28T09:59:59Z"), now)).toBe(false);
    expect(isShareActive(null, now)).toBe(false);
  });

  it("reject malformed values before any lookup", () => {
    expect(isWellFormedToken(generateShareToken())).toBe(true);
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken("../../etc/passwd")).toBe(false);
  });

  it("build the shareable URL without a double slash", () => {
    expect(shareUrl("http://localhost:3000/", "abc")).toBe("http://localhost:3000/s/abc");
  });
});
