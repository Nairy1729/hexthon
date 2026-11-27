import PQueue, { TimeoutError } from "p-queue";

export const DEFAULT_EXEC_CONCURRENCY = 2;
export const JOB_TIMEOUT_MS = 45_000;

export type QueueStats = {
  /** Jobs running now. */
  pending: number;
  /** Jobs waiting for a free slot. */
  size: number;
  concurrency: number;
};

/** A run is already in flight for this session. */
export class RunInProgressError extends Error {
  readonly code = "run_in_progress" as const;

  constructor(sessionId: string) {
    super(`A run is already in progress for session ${sessionId}.`);
    this.name = "RunInProgressError";
  }
}

/** The job exceeded its time limit once it started running. */
export class RunTimeoutError extends Error {
  readonly code = "run_timeout" as const;

  constructor(timeoutMs: number) {
    super(`The run exceeded ${timeoutMs} ms.`);
    this.name = "RunTimeoutError";
  }
}

export type RunQueue = {
  enqueueRun<T>(sessionId: string, fn: () => Promise<T>): Promise<T>;
  getQueueStats(): QueueStats;
  /** True while a run for this session is queued or running. Synchronous. */
  isRunInFlight(sessionId: string): boolean;
};

/**
 * In-process queue (no Redis). Concurrency applies across sessions; a
 * per-session lock rejects a second run for a session that already has one
 * queued or running. A job that exceeds `timeoutMs` rejects with
 * `RunTimeoutError` and frees its slot (p-queue rejects on timeout).
 */
export function createRunQueue(options: {
  concurrency: number;
  timeoutMs?: number;
}): RunQueue {
  const timeoutMs = options.timeoutMs ?? JOB_TIMEOUT_MS;
  const queue = new PQueue({ concurrency: options.concurrency, timeout: timeoutMs });
  const locks = new Map<string, Promise<unknown>>();

  return {
    enqueueRun<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
      if (locks.has(sessionId)) {
        return Promise.reject(new RunInProgressError(sessionId));
      }
      const job = queue
        .add(() => fn())
        .then((value) => value as T)
        .catch((error: unknown) => {
          if (error instanceof TimeoutError) throw new RunTimeoutError(timeoutMs);
          throw error;
        })
        .finally(() => {
          locks.delete(sessionId);
        });
      locks.set(sessionId, job);
      // The caller handles rejections; the map entry must not raise its own.
      job.catch(() => undefined);
      return job;
    },
    isRunInFlight: (sessionId) => locks.has(sessionId),
    getQueueStats() {
      return {
        pending: queue.pending,
        size: queue.size,
        concurrency: queue.concurrency,
      };
    },
  };
}

function readConcurrency(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_EXEC_CONCURRENCY;
}

// Next dev reloads modules on every edit. Keeping the singleton on globalThis
// stops a second queue (and a second set of locks) from appearing.
const globalForQueue = globalThis as unknown as { verdictRunQueue?: RunQueue };

function getRunQueue(): RunQueue {
  if (!globalForQueue.verdictRunQueue) {
    globalForQueue.verdictRunQueue = createRunQueue({
      concurrency: readConcurrency(process.env.EXEC_CONCURRENCY),
    });
    // First use in this process: runs left queued or running by a previous
    // process can never finish. Fire and forget; a failure must not block runs.
    void import("./reconcile")
      .then(({ reconcileStaleRuns }) => reconcileStaleRuns())
      .then((count) => {
        if (count > 0) console.warn(`reconcile: failed ${count} stale run(s)`);
      })
      .catch((error: unknown) => console.error("reconcile: failed", error));
  }
  return globalForQueue.verdictRunQueue;
}

export function enqueueRun<T>(
  sessionId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return getRunQueue().enqueueRun(sessionId, fn);
}

export function isRunInFlight(sessionId: string): boolean {
  return getRunQueue().isRunInFlight(sessionId);
}

export function getQueueStats(): QueueStats {
  return getRunQueue().getQueueStats();
}
