/**
 * A per-key minimum spacing between calls, in memory. The generate and run
 * routes allow one call per session every 2 seconds. Pure given `now`.
 */
export type RateLimiter = {
  /** True when the call may proceed (and is recorded); false when it came too soon. */
  allow(key: string, now?: number): boolean;
  reset(): void;
};

export function createRateLimiter(intervalMs: number, maxKeys = 5000): RateLimiter {
  const lastCall = new Map<string, number>();
  return {
    allow(key, now = Date.now()) {
      const last = lastCall.get(key);
      if (last !== undefined && now - last < intervalMs) return false;
      lastCall.set(key, now);
      if (lastCall.size > maxKeys) {
        // Drop the oldest entries; they are long past the interval.
        for (const [oldKey, at] of lastCall) {
          if (now - at >= intervalMs) lastCall.delete(oldKey);
        }
      }
      return true;
    },
    reset() {
      lastCall.clear();
    },
  };
}

export const RATE_LIMIT_INTERVAL_MS = 2000;

const globalForLimit = globalThis as unknown as {
  verdictGenerateLimiter?: RateLimiter;
  verdictRunLimiter?: RateLimiter;
  verdictBriefingLimiter?: RateLimiter;
  verdictRecomputeLimiter?: RateLimiter;
};

export const generateLimiter = (globalForLimit.verdictGenerateLimiter ??= createRateLimiter(RATE_LIMIT_INTERVAL_MS));
export const runLimiter = (globalForLimit.verdictRunLimiter ??= createRateLimiter(RATE_LIMIT_INTERVAL_MS));
export const briefingLimiter = (globalForLimit.verdictBriefingLimiter ??= createRateLimiter(RATE_LIMIT_INTERVAL_MS));
export const recomputeLimiter = (globalForLimit.verdictRecomputeLimiter ??= createRateLimiter(RATE_LIMIT_INTERVAL_MS));
