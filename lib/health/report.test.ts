import { describe, expect, it } from "vitest";
import { describeHealth, summarizeHealth, type HealthReport } from "./report";

const local = { kind: "local", pythonResolved: true, nodeResolved: true } as const;

describe("summarizeHealth", () => {
  it("is ok when everything resolves", () => {
    expect(summarizeHealth({ db: "ok", aiConfigured: true, executor: local })).toEqual({ status: "ok", failing: [] });
  });

  it("is degraded when an interpreter or the AI key is missing", () => {
    expect(summarizeHealth({ db: "ok", aiConfigured: true, executor: { ...local, pythonResolved: false } })).toEqual({
      status: "degraded",
      failing: ["executor"],
    });
    expect(summarizeHealth({ db: "ok", aiConfigured: false, executor: local }).failing).toEqual(["ai"]);
  });

  it("is down when the database fails, and lists every failing part", () => {
    expect(summarizeHealth({ db: "error", aiConfigured: false, executor: local })).toEqual({
      status: "down",
      failing: ["database", "ai"],
    });
  });

  it("does not require interpreters for Piston", () => {
    const piston = { kind: "piston", pythonResolved: null, nodeResolved: null } as const;
    expect(summarizeHealth({ db: "ok", aiConfigured: true, executor: piston }).status).toBe("ok");
  });
});

describe("describeHealth", () => {
  const report = (overrides: Partial<HealthReport>): HealthReport => ({
    status: "ok",
    db: "ok",
    ai: { provider: "mock", model: "verdict-mock", mode: "mock", configured: true },
    executor: local,
    version: "1.0.0",
    uptimeSec: 12.4,
    failing: [],
    ...overrides,
  });

  it("names the live mode when healthy", () => {
    expect(describeHealth(report({}))).toBe("Database ok · Mock AI · local executor · up 12 s");
  });

  it("names the failing part", () => {
    expect(describeHealth(report({ failing: ["executor"], executor: { ...local, pythonResolved: false } }))).toMatch(
      /Python 3 not found/,
    );
    expect(describeHealth(report({ failing: ["database"] }))).toBe("Database unreachable");
    expect(describeHealth(null)).toBe("Checking services");
  });
});
