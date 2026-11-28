import { describe, expect, it, vi } from "vitest";
import { parsePersona, personaHome, PERSONAS } from "@/lib/persona";
import { ADMIN_ONLY, EVALUATOR_OR_ADMIN, denyUnless, forbiddenResponse } from "@/lib/auth/guard";

const mockState = vi.hoisted(() => ({ currentPersona: "candidate" as "candidate" | "evaluator" | "admin" }));

vi.mock("@/lib/persona", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/persona")>();
  return {
    ...actual,
    getPersona: async () => mockState.currentPersona,
  };
});

describe("Security & Access Control (OWASP A01: Broken Access Control Defenses)", () => {
  describe("parsePersona - Least Privilege & Insecure Default Prevention (CWE-276)", () => {
    it("parses valid personas correctly", () => {
      expect(parsePersona("candidate")).toBe("candidate");
      expect(parsePersona("evaluator")).toBe("evaluator");
      expect(parsePersona("admin")).toBe("admin");
    });

    it("defaults to 'candidate' (least privilege) when persona is undefined, null, or empty", () => {
      expect(parsePersona(undefined)).toBe("candidate");
      expect(parsePersona(null)).toBe("candidate");
      expect(parsePersona("")).toBe("candidate");
    });

    it("rejects malicious or forged persona strings by defaulting safely to 'candidate'", () => {
      const maliciousPayloads = [
        "root",
        "superadmin",
        "admin'",
        "<script>alert(1)</script>",
        "__proto__",
        "constructor",
        "ADMIN",
        " evaluator ",
        "../admin",
      ];
      for (const payload of maliciousPayloads) {
        expect(parsePersona(payload)).toBe("candidate");
      }
    });
  });

  describe("personaHome - Secure Navigation Routing", () => {
    it("routes candidate to /candidate", () => {
      expect(personaHome("candidate")).toBe("/candidate");
    });

    it("routes evaluator to /evaluator", () => {
      expect(personaHome("evaluator")).toBe("/evaluator");
    });

    it("routes admin to /admin", () => {
      expect(personaHome("admin")).toBe("/admin");
    });
  });

  describe("Server Action & Route Authorization Guards (CWE-285)", () => {
    it("denyUnless returns forbidden when candidate accesses admin or evaluator actions", async () => {
      mockState.currentPersona = "candidate";

      const adminDenied = await denyUnless(ADMIN_ONLY);
      expect(adminDenied).toEqual({ ok: false, error: "forbidden" });

      const evaluatorDenied = await denyUnless(EVALUATOR_OR_ADMIN);
      expect(evaluatorDenied).toEqual({ ok: false, error: "forbidden" });
    });

    it("denyUnless permits access when authorized persona is used", async () => {
      mockState.currentPersona = "admin";
      expect(await denyUnless(ADMIN_ONLY)).toBeNull();
      expect(await denyUnless(EVALUATOR_OR_ADMIN)).toBeNull();

      mockState.currentPersona = "evaluator";
      expect(await denyUnless(EVALUATOR_OR_ADMIN)).toBeNull();
      expect(await denyUnless(ADMIN_ONLY)).toEqual({ ok: false, error: "forbidden" });
    });

    it("forbiddenResponse returns 403 HTTP response for unauthorized personas", async () => {
      mockState.currentPersona = "candidate";
      const res = await forbiddenResponse(ADMIN_ONLY);
      expect(res).not.toBeNull();
      expect(res?.status).toBe(403);
    });
  });
});
