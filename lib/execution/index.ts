import { localExecutor } from "./local";
import { PistonExecutor } from "./piston";
import type { Executor, ExecutorInfo } from "./types";

export { ExecutorError } from "./types";
export type { Executor, ExecutorInfo, RunInput, RunResult } from "./types";

type Env = Record<string, string | undefined>;

const DEFAULT_PISTON_URL = "http://localhost:2000/api/v2";

function executorKind(env: Env): "local" | "piston" {
  return env.EXECUTOR?.trim().toLowerCase() === "piston" ? "piston" : "local";
}

let pistonCache: { url: string; executor: PistonExecutor } | null = null;

/**
 * `EXECUTOR=local` (default) spawns a child process on this machine.
 * `EXECUTOR=piston` calls `PISTON_URL`. The Piston client is cached per URL so
 * the public-API rate gap is shared by every run in this process.
 */
export function getExecutor(env: Env = process.env): Executor {
  if (executorKind(env) === "local") return localExecutor;
  const url = env.PISTON_URL?.trim() || DEFAULT_PISTON_URL;
  if (!pistonCache || pistonCache.url !== url) {
    pistonCache = { url, executor: new PistonExecutor(url) };
  }
  return pistonCache.executor;
}

/** For display. `local` is process isolation only; Piston runs in containers. */
export function describeExecutor(env: Env = process.env): ExecutorInfo {
  return executorKind(env) === "piston"
    ? { kind: "piston", isolation: "container" }
    : { kind: "local", isolation: "process" };
}
