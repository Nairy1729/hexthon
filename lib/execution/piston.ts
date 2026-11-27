import { z } from "zod";
import {
  ExecutorError,
  type Executor,
  type RunInput,
  type RunResult,
} from "./types";

const COMPILE_TIMEOUT_MS = 10_000;
const DEFAULT_RUN_TIMEOUT_MS = 3000;
/** Network and queueing headroom on top of the program's own timeout. */
const REQUEST_HEADROOM_MS = 15_000;
const PUBLIC_MIN_GAP_MS = 250;

const FILE_NAMES = { python: "solution.py", javascript: "solution.js" } as const;

const stageSchema = z
  .object({
    stdout: z.string().default(""),
    stderr: z.string().default(""),
    code: z.number().nullable().optional(),
    signal: z.string().nullable().optional(),
  })
  .passthrough();

const responseSchema = z
  .object({
    run: stageSchema,
    compile: stageSchema.optional(),
  })
  .passthrough();

type FetchLike = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export type PistonOptions = {
  fetch?: FetchLike;
  /** Overrides the minimum gap between calls. Defaults to 250ms for emkc.org, else 0. */
  minGapMs?: number;
};

/**
 * Accepts `http://localhost:2000`, `http://localhost:2000/api/v2`, or
 * `https://emkc.org/api/v2/piston` and returns the base URL without a trailing
 * slash. A bare origin gets the default `/api/v2` path.
 */
export function normalizePistonUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    if (url.pathname === "" || url.pathname === "/") {
      return `${url.origin}/api/v2`;
    }
  } catch {
    // Leave invalid URLs for the request to reject with a clear message.
  }
  return trimmed;
}

export class PistonExecutor implements Executor {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly minGapMs: number;
  private gate: Promise<void> = Promise.resolve();
  private lastCallAt = 0;

  constructor(baseUrl: string, options: PistonOptions = {}) {
    this.baseUrl = normalizePistonUrl(baseUrl);
    this.fetchImpl = options.fetch ?? (fetch as unknown as FetchLike);
    this.minGapMs =
      options.minGapMs ??
      (this.baseUrl.includes("emkc.org") ? PUBLIC_MIN_GAP_MS : 0);
  }

  /** Serializes calls with a minimum gap, for the public rate limit. */
  private waitForTurn(): Promise<void> {
    if (this.minGapMs <= 0) return Promise.resolve();
    const turn = this.gate.then(async () => {
      const wait = this.lastCallAt + this.minGapMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastCallAt = Date.now();
    });
    this.gate = turn.catch(() => undefined);
    return turn;
  }

  async run(input: RunInput): Promise<RunResult> {
    const timeoutMs = input.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS;
    const url = `${this.baseUrl}/execute`;
    const body = JSON.stringify({
      language: input.language,
      version: "*",
      files: [{ name: FILE_NAMES[input.language], content: input.program }],
      stdin: input.stdin,
      run_timeout: timeoutMs,
      compile_timeout: COMPILE_TIMEOUT_MS,
    });

    await this.waitForTurn();
    const started = Date.now();
    let response: Awaited<ReturnType<FetchLike>>;
    let text: string;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(timeoutMs + REQUEST_HEADROOM_MS),
      });
      text = await response.text();
    } catch (error) {
      throw new ExecutorError(
        "executor_unavailable",
        `Could not reach Piston at ${this.baseUrl}: ${describeError(error)}`,
      );
    }

    if (!response.ok) {
      throw new ExecutorError(
        "executor_unavailable",
        `Piston at ${this.baseUrl} returned HTTP ${response.status}: ${truncate(text)}`,
      );
    }

    let parsed: z.infer<typeof responseSchema>;
    try {
      parsed = responseSchema.parse(JSON.parse(text));
    } catch {
      throw new ExecutorError(
        "executor_unavailable",
        `Piston at ${this.baseUrl} returned an unexpected response: ${truncate(text)}`,
      );
    }

    const { run, compile } = parsed;
    // A failed compile stage means the program never ran.
    if (compile && compile.code !== undefined && compile.code !== null && compile.code !== 0) {
      return {
        stdout: compile.stdout,
        stderr: compile.stderr,
        exitCode: compile.code,
        durationMs: Date.now() - started,
        timedOut: false,
      };
    }
    return {
      stdout: run.stdout,
      stderr: run.stderr,
      exitCode: run.code ?? null,
      durationMs: Date.now() - started,
      timedOut: run.signal === "SIGKILL",
    };
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : "";
    return `${error.message}${cause}`;
  }
  return "unknown error";
}

function truncate(text: string, max = 200): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}
