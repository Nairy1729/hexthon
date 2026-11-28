/** `pnpm demo:check` warns when the dev server's heap passes 1.5 GB. */
export const HEAP_WARN_MB = 1536;

export function heapUsedMb(bytes: number = process.memoryUsage().heapUsed): number {
  return Math.round(bytes / (1024 * 1024));
}

export function heapStatus(usedMb: number): "ok" | "warn" {
  return usedMb > HEAP_WARN_MB ? "warn" : "ok";
}
