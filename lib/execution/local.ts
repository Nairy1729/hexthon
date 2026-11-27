import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ExecutorError,
  type Executor,
  type RunInput,
  type RunResult,
} from "./types";

export { ExecutorError } from "./types";
export type { Executor, RunInput, RunResult } from "./types";

const MAX_OUTPUT_BYTES = 64 * 1024;

export const pythonMissingMessage =
  "Python 3 is not available. Install Python 3 and ensure `python`, `python3`, or `py -3` works on PATH.";

type PythonCommand = { command: string; prefixArgs: string[] };

/** Tried in order. `py -3` is the Windows launcher. */
const PYTHON_CANDIDATES: PythonCommand[] = [
  { command: "python", prefixArgs: [] },
  { command: "python3", prefixArgs: [] },
  { command: "py", prefixArgs: ["-3"] },
];

let resolvedPython: PythonCommand | null = null;

/**
 * Resolves the Python 3 interpreter once and caches it. Spawns without a shell,
 * so `py -3` is a command plus a prefix argument rather than a shell string.
 * The Windows Store `python` stub fails the "Python 3" version check and is
 * skipped.
 */
export function resolvePython(): PythonCommand {
  if (resolvedPython) return resolvedPython;
  for (const candidate of PYTHON_CANDIDATES) {
    if (pythonCommandWorks(candidate)) {
      resolvedPython = candidate;
      return candidate;
    }
  }
  throw new Error(pythonMissingMessage);
}

/** Display form of the resolved interpreter, e.g. `python` or `py -3`. */
export function resolvePythonCommand(): string {
  const { command, prefixArgs } = resolvePython();
  return [command, ...prefixArgs].join(" ");
}

export async function runLocal(input: RunInput): Promise<RunResult> {
  const timeoutMs = input.timeoutMs ?? 3000;
  const dir = path.join(tmpdir(), `verdict-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  try {
    const fileName = input.language === "python" ? "main.py" : "main.js";
    let command = "node";
    let prefixArgs: string[] = [];
    if (input.language === "python") {
      try {
        ({ command, prefixArgs } = resolvePython());
      } catch (error) {
        throw new ExecutorError(
          "executor_unavailable",
          error instanceof Error ? error.message : pythonMissingMessage,
        );
      }
    }
    const filePath = path.join(dir, fileName);
    await writeFile(filePath, input.program, "utf8");
    return await execute(
      command,
      [...prefixArgs, filePath],
      dir,
      input.stdin,
      timeoutMs,
    );
  } finally {
    try {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // A killed process can hold the directory briefly on Windows.
    }
  }
}

export const localExecutor: Executor = {
  run: (input) => runLocal(input),
};

function pythonCommandWorks({ command, prefixArgs }: PythonCommand): boolean {
  const result = spawnSync(command, [...prefixArgs, "--version"], {
    encoding: "utf8",
    env: restrictedEnv(),
    windowsHide: true,
    timeout: 5000,
  });
  if (result.error || result.status !== 0) return false;
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  return output.includes("Python 3");
}

/**
 * Only PATH reaches the child. Windows additionally needs SYSTEMROOT and
 * PATHEXT for node and python to start.
 */
function restrictedEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "" };
  if (process.platform === "win32") {
    env.SYSTEMROOT = process.env.SYSTEMROOT ?? process.env.SystemRoot ?? "";
    env.PATHEXT = process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD";
  }
  return env as NodeJS.ProcessEnv;
}

function execute(
  command: string,
  args: string[],
  cwd: string,
  stdin: string,
  timeoutMs: number,
): Promise<RunResult> {
  const started = Date.now();
  // No `shell: true`: arguments are passed as an array, never through cmd.exe.
  const child = spawn(command, args, {
    cwd,
    env: restrictedEnv(),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const streams = child as ChildProcessWithoutNullStreams;
  const stdout = capture(streams.stdout);
  const stderr = capture(streams.stderr);

  let timedOut = false;
  let exitCode: number | null = null;
  const timer = setTimeout(() => {
    timedOut = true;
    try {
      streams.kill();
    } catch {
      // The process may already have exited.
    }
  }, timeoutMs);

  const completed = new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle();
    };
    streams.on("error", (error) => {
      finish(() =>
        reject(
          new ExecutorError(
            "executor_unavailable",
            `Could not start \`${command}\`: ${error.message}`,
          ),
        ),
      );
    });
    streams.on("close", (code) => {
      exitCode = code;
      finish(() => resolve());
    });
  });

  streams.stdin.on("error", () => {
    // EPIPE when the program exits before reading stdin.
  });
  streams.stdin.write(stdin);
  streams.stdin.end();

  return completed.then(() => ({
    stdout: stdout.text(),
    stderr: stderr.text(),
    exitCode,
    durationMs: Date.now() - started,
    timedOut,
  }));
}

function capture(stream: NodeJS.ReadableStream): { text: () => string } {
  const chunks: Buffer[] = [];
  let size = 0;
  stream.on("data", (chunk: Buffer | string) => {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    if (size >= MAX_OUTPUT_BYTES) return;
    const remaining = MAX_OUTPUT_BYTES - size;
    const slice =
      buffer.length > remaining ? buffer.subarray(0, remaining) : buffer;
    chunks.push(slice);
    size += slice.length;
  });
  return {
    text: () => Buffer.concat(chunks).toString("utf8"),
  };
}
