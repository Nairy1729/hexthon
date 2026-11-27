import { spawnSync } from "node:child_process";
import { describeExecutor } from "@/lib/execution";
import { resolvePythonCommand } from "@/lib/execution/local";

export type HealthPart = "database" | "ai" | "executor";

export type ExecutorHealth = {
  kind: "local" | "piston";
  /** null when the executor is Piston: interpreters live in the container. */
  pythonResolved: boolean | null;
  nodeResolved: boolean | null;
};

const CACHE_MS = 60_000;
let cached: { at: number; value: ExecutorHealth } | null = null;

// Named once so the bundler does not try to resolve the command as a module.
const NODE_COMMAND: string = process.env.VERDICT_NODE_COMMAND?.trim() || "node";
const VERSION_FLAG: string = "--version";

function nodeWorks(): boolean {
  try {
    return spawnSync(NODE_COMMAND, [VERSION_FLAG], { timeout: 4000, windowsHide: true }).status === 0;
  } catch {
    return false;
  }
}

function pythonWorks(): boolean {
  try {
    resolvePythonCommand();
    return true;
  } catch {
    return false;
  }
}

/** Whether the interpreters the local executor needs resolve. Cached for 60 s: spawning is not free. */
export function executorHealth(now = Date.now()): ExecutorHealth {
  const info = describeExecutor();
  if (info.kind === "piston") return { kind: "piston", pythonResolved: null, nodeResolved: null };
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  const value: ExecutorHealth = { kind: "local", pythonResolved: pythonWorks(), nodeResolved: nodeWorks() };
  cached = { at: now, value };
  return value;
}
