import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "../middleware";

function call(path: string, persona?: string) {
  const request = new NextRequest(`http://localhost:3000${path}`, {
    headers: persona ? { cookie: `verdict_persona=${persona}` } : {},
  });
  return middleware(request);
}

describe("middleware", () => {
  it("serves / to every visitor and never redirects it", () => {
    for (const persona of [undefined, "candidate", "evaluator", "admin", "garbage"]) {
      const response = call("/", persona);
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("only /enter sends a visitor to their persona home, defaulting securely to candidate", () => {
    expect(call("/enter", "candidate").headers.get("location")).toBe("http://localhost:3000/candidate");
    expect(call("/enter", "evaluator").headers.get("location")).toBe("http://localhost:3000/evaluator");
    expect(call("/enter", "admin").headers.get("location")).toBe("http://localhost:3000/admin");
    // Secure default: unauthenticated or invalid cookies MUST redirect to /candidate (least privilege), never /admin
    expect(call("/enter", undefined).headers.get("location")).toBe("http://localhost:3000/candidate");
    expect(call("/enter", "invalid_garbage").headers.get("location")).toBe("http://localhost:3000/candidate");
  });

  it("attaches defensive security headers to all responses", () => {
    const res = call("/");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("X-XSS-Protection")).toBe("1; mode=block");
    expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("Permissions-Policy")).toContain("camera=()");
  });
});
