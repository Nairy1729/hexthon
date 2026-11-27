import { and, inArray, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { executionRuns } from "@/lib/db/schema";
import { INTERRUPTED_NOTE } from "./sanitize";

/** Longer than the 45 s job timeout, so a live run is never touched. */
export const STALE_RUN_AFTER_MS = 90_000;

export { INTERRUPTED_NOTE };

/**
 * Marks runs that were queued or running more than 90 seconds ago as `failed`
 * with no results. The queue lives in memory, so a restart orphans them. The
 * candidate sees the failure "Interrupted by server restart" (the sanitizer
 * derives it from a failed run with empty results). Returns the rows changed.
 */
export async function reconcileStaleRuns(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_RUN_AFTER_MS);
  const rows = await db
    .update(executionRuns)
    .set({ status: "failed", results: [], updatedAt: now })
    .where(
      and(
        inArray(executionRuns.status, ["queued", "running"]),
        lt(executionRuns.updatedAt, cutoff),
      ),
    )
    .returning({ id: executionRuns.id });
  return rows.length;
}
