import { NextResponse } from "next/server";
import { describeExecutor } from "@/lib/execution";
import { getQueueStats } from "@/lib/execution/queue";
import { reconcileStaleRuns } from "@/lib/execution/reconcile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Liveness plus queue stats and executor info. Also reconciles stale runs, so
 * polling this after a restart clears runs the old process left behind.
 */
export async function GET() {
  const executor = describeExecutor();
  const queue = getQueueStats();
  try {
    const reconciledRuns = await reconcileStaleRuns();
    return NextResponse.json({
      status: "ok",
      database: "ok",
      queue,
      executor,
      reconciledRuns,
      time: new Date().toISOString(),
    });
  } catch (error) {
    console.error("health: database check failed", error);
    return NextResponse.json(
      {
        status: "degraded",
        database: "unreachable",
        queue,
        executor,
        time: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
