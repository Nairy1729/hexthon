/**
 * Runs once when the server boots: validate the environment (one readable
 * block and exit 1 if it is wrong), then mark runs the previous process left
 * queued or running as failed. Skipped during `next build`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { assertEnvOnBoot } = await import("@/lib/env");
  assertEnvOnBoot();

  try {
    const { reconcileStaleRuns } = await import("@/lib/execution/reconcile");
    const reconciled = await reconcileStaleRuns();
    console.log(`boot: environment ok, ${reconciled} stale run${reconciled === 1 ? "" : "s"} reconciled`);
  } catch (error) {
    console.warn("boot: database not reachable yet; the health pill will show it", error instanceof Error ? error.message : error);
  }
}
