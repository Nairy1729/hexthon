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

  it("only /enter sends a visitor to their persona home", () => {
    expect(call("/enter", "candidate").headers.get("location")).toBe("http://localhost:3000/candidate");
    expect(call("/enter", "evaluator").headers.get("location")).toBe("http://localhost:3000/evaluator");
  });
});
