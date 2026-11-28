import { NextResponse } from "next/server";
import pkg from "@/package.json";
import { sql } from "drizzle-orm";
import { describeProvider } from "@/lib/ai/providers";
import { googleApiKey } from "@/lib/ai/providers";
import { db } from "@/lib/db";
import { getQueueStats } from "@/lib/execution/queue";
import { reconcileStaleRuns } from "@/lib/execution/reconcile";
import { executorHealth } from "@/lib/health/executor";
import { heapUsedMb } from "@/lib/health/heap";
import { summarizeHealth, type HealthReport } from "@/lib/health/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function aiConfigured(provider: string, mode: "mock" | "live"): boolean {
  if (mode === "mock") return true;
  if (provider === "google") return googleApiKey() !== "";
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY?.trim());
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/**
 * Liveness for the nav pill, `pnpm demo:check` and uptime probes: database,
 * AI mode, executor, version, uptime. Never includes a key or a connection
 * string. Also reconciles stale runs, so polling after a restart clears runs the
 * old process left behind. 503 only when the database is unreachable.
 */
export async function GET() {
  const queue = getQueueStats();
  const executor = executorHealth();
  let ai: { provider: string; model: string; mode: "mock" | "live" };
  try {
    ai = describeProvider();
  } catch {
    ai = { provider: "invalid", model: "none", mode: "live" };
  }
  const configured = ai.provider !== "invalid" && aiConfigured(ai.provider, ai.mode);

  let dbStatus: "ok" | "error" = "ok";
  let reconciledRuns = 0;
  try {
    await db.execute(sql`select 1`);
    reconciledRuns = await reconcileStaleRuns();
  } catch (error) {
    console.error("health: database check failed", error);
    dbStatus = "error";
  }

  const summary = summarizeHealth({ db: dbStatus, aiConfigured: configured, executor });
  const body: HealthReport & { queue: typeof queue; reconciledRuns: number; heapUsedMb: number; time: string } = {
    status: summary.status,
    db: dbStatus,
    ai: { ...ai, configured },
    executor,
    version: pkg.version,
    uptimeSec: Math.round(process.uptime()),
    failing: summary.failing,
    queue,
    reconciledRuns,
    heapUsedMb: heapUsedMb(),
    time: new Date().toISOString(),
  };
  return NextResponse.json(body, { status: dbStatus === "ok" ? 200 : 503 });
}
