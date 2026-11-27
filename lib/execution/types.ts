import type { ExecutionLanguage } from "./harness";

export type RunInput = {
  language: ExecutionLanguage;
  program: string;
  stdin: string;
  timeoutMs?: number;
};

export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
};

export interface Executor {
  run(input: RunInput): Promise<RunResult>;
}

export type ExecutorErrorCode = "executor_unavailable";

/** Thrown when the backend cannot run code at all (not when the code fails). */
export class ExecutorError extends Error {
  readonly code: ExecutorErrorCode;

  constructor(code: ExecutorErrorCode, message: string) {
    super(message);
    this.name = "ExecutorError";
    this.code = code;
  }
}

export type ExecutorInfo = {
  kind: "local" | "piston";
  isolation: "process" | "container";
};
