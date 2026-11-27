import type { ExecutorHealth, HealthPart } from "./executor";

export type HealthStatus = "ok" | "degraded" | "down";

export type HealthReport = {
  status: HealthStatus;
  db: "ok" | "error";
  ai: { provider: string; model: string; mode: "mock" | "live"; configured: boolean };
  executor: ExecutorHealth;
  version: string;
  uptimeSec: number;
  /** The parts that are failing, for the pill tooltip. */
  failing: HealthPart[];
};

export function summarizeHealth(input: {
  db: "ok" | "error";
  aiConfigured: boolean;
  executor: ExecutorHealth;
}): { status: HealthStatus; failing: HealthPart[] } {
  const failing: HealthPart[] = [];
  if (input.db === "error") failing.push("database");
  if (!input.aiConfigured) failing.push("ai");
  if (input.executor.kind === "local" && (!input.executor.pythonResolved || !input.executor.nodeResolved)) {
    failing.push("executor");
  }
  const status: HealthStatus = input.db === "error" ? "down" : failing.length > 0 ? "degraded" : "ok";
  return { status, failing };
}

/** The pill's tooltip: names the failing part, or the live mode when all is well. */
export function describeHealth(report: HealthReport | null): string {
  if (!report) return "Checking services";
  if (report.failing.length === 0) {
    const ai = report.ai.mode === "mock" ? "Mock AI" : `${report.ai.provider} ${report.ai.model}`;
    return `Database ok · ${ai} · ${report.executor.kind} executor · up ${Math.floor(report.uptimeSec)} s`;
  }
  const names: Record<HealthPart, string> = {
    database: "Database unreachable",
    ai: "AI provider not configured (set its API key, or MOCK_AI=true)",
    executor:
      report.executor.pythonResolved === false
        ? "Python 3 not found on PATH; Python runs will fail"
        : "Node not found on PATH; JavaScript runs will fail",
  };
  return report.failing.map((part) => names[part]).join(" · ");
}
