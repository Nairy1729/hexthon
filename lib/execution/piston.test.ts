import { describe, expect, it } from "vitest";
import { describeExecutor, getExecutor } from "./index";
import { localExecutor } from "./local";
import { normalizePistonUrl, PistonExecutor } from "./piston";
import { ExecutorError } from "./types";

type Call = { url: string; body: Record<string, unknown>; at: number };

function fakeFetch(
  respond: () => { status?: number; body: unknown } | Error,
  calls: Call[] = [],
) {
  const fetchImpl = async (
    url: string,
    init: { body: string; signal: AbortSignal },
  ) => {
    calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown>, at: Date.now() });
    const outcome = respond();
    if (outcome instanceof Error) throw outcome;
    const status = outcome.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof outcome.body === "string" ? outcome.body : JSON.stringify(outcome.body),
    };
  };
  return { fetchImpl, calls };
}

const input = {
  language: "python" as const,
  program: "print(1)",
  stdin: "{}",
  timeoutMs: 2500,
};

describe("normalizePistonUrl", () => {
  it("adds /api/v2 to a bare origin and keeps explicit paths", () => {
    expect(normalizePistonUrl("http://localhost:2000")).toBe("http://localhost:2000/api/v2");
    expect(normalizePistonUrl("http://localhost:2000/")).toBe("http://localhost:2000/api/v2");
    expect(normalizePistonUrl("http://localhost:2000/api/v2/")).toBe(
      "http://localhost:2000/api/v2",
    );
    expect(normalizePistonUrl("https://emkc.org/api/v2/piston")).toBe(
      "https://emkc.org/api/v2/piston",
    );
  });
});

describe("PistonExecutor", () => {
  it("posts the documented payload and maps the run stage", async () => {
    const { fetchImpl, calls } = fakeFetch(() => ({
      body: { run: { stdout: "out", stderr: "err", code: 3, signal: null } },
    }));
    const executor = new PistonExecutor("http://localhost:2000/api/v2", { fetch: fetchImpl });
    const result = await executor.run(input);
    expect(calls[0]?.url).toBe("http://localhost:2000/api/v2/execute");
    expect(calls[0]?.body).toEqual({
      language: "python",
      version: "*",
      files: [{ name: "solution.py", content: "print(1)" }],
      stdin: "{}",
      run_timeout: 2500,
      compile_timeout: 10000,
    });
    expect(result).toMatchObject({
      stdout: "out",
      stderr: "err",
      exitCode: 3,
      timedOut: false,
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("uses solution.js for JavaScript", async () => {
    const { fetchImpl, calls } = fakeFetch(() => ({
      body: { run: { stdout: "", stderr: "", code: 0, signal: null } },
    }));
    await new PistonExecutor("http://x/api/v2", { fetch: fetchImpl }).run({
      ...input,
      language: "javascript",
    });
    expect(calls[0]?.body.files).toEqual([{ name: "solution.js", content: "print(1)" }]);
  });

  it("maps SIGKILL to timedOut", async () => {
    const { fetchImpl } = fakeFetch(() => ({
      body: { run: { stdout: "", stderr: "", code: null, signal: "SIGKILL" } },
    }));
    const result = await new PistonExecutor("http://x/api/v2", { fetch: fetchImpl }).run(input);
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
  });

  it("rejects network failures with executor_unavailable", async () => {
    const { fetchImpl } = fakeFetch(() => new Error("fetch failed"));
    const promise = new PistonExecutor("http://x/api/v2", { fetch: fetchImpl }).run(input);
    await expect(promise).rejects.toBeInstanceOf(ExecutorError);
    await expect(promise).rejects.toMatchObject({ code: "executor_unavailable" });
  });

  it("rejects HTTP errors with executor_unavailable and the status", async () => {
    const { fetchImpl } = fakeFetch(() => ({
      status: 401,
      body: { message: "Public Piston API is whitelist only" },
    }));
    await expect(
      new PistonExecutor("https://emkc.org/api/v2/piston", { fetch: fetchImpl }).run(input),
    ).rejects.toMatchObject({
      code: "executor_unavailable",
      message: expect.stringContaining("HTTP 401"),
    });
  });

  it("rejects an unexpected response body", async () => {
    const { fetchImpl } = fakeFetch(() => ({ body: "<html>gateway</html>" }));
    await expect(
      new PistonExecutor("http://x/api/v2", { fetch: fetchImpl }).run(input),
    ).rejects.toMatchObject({ code: "executor_unavailable" });
  });

  it("serializes emkc.org calls with at least a 250 ms gap", async () => {
    const calls: Call[] = [];
    const { fetchImpl } = fakeFetch(
      () => ({ body: { run: { stdout: "", stderr: "", code: 0, signal: null } } }),
      calls,
    );
    const executor = new PistonExecutor("https://emkc.org/api/v2/piston", { fetch: fetchImpl });
    await Promise.all([executor.run(input), executor.run(input), executor.run(input)]);
    expect(calls).toHaveLength(3);
    const first = calls[0]?.at ?? 0;
    const second = calls[1]?.at ?? 0;
    const third = calls[2]?.at ?? 0;
    expect(second - first).toBeGreaterThanOrEqual(240);
    expect(third - second).toBeGreaterThanOrEqual(240);
  });

  it("does not throttle a local Piston", async () => {
    const calls: Call[] = [];
    const { fetchImpl } = fakeFetch(
      () => ({ body: { run: { stdout: "", stderr: "", code: 0, signal: null } } }),
      calls,
    );
    const executor = new PistonExecutor("http://localhost:2000/api/v2", { fetch: fetchImpl });
    await Promise.all([executor.run(input), executor.run(input), executor.run(input)]);
    const span = (calls[2]?.at ?? 0) - (calls[0]?.at ?? 0);
    expect(span).toBeLessThan(200);
  });
});

describe("getExecutor and describeExecutor", () => {
  it("defaults to the local executor with process isolation", () => {
    expect(getExecutor({})).toBe(localExecutor);
    expect(describeExecutor({})).toEqual({ kind: "local", isolation: "process" });
    expect(describeExecutor({ EXECUTOR: "nonsense" })).toEqual({
      kind: "local",
      isolation: "process",
    });
  });

  it("selects Piston with container isolation and caches the client per URL", () => {
    const env = { EXECUTOR: "piston", PISTON_URL: "http://localhost:2000" };
    expect(describeExecutor(env)).toEqual({ kind: "piston", isolation: "container" });
    const first = getExecutor(env);
    expect(first).toBeInstanceOf(PistonExecutor);
    expect(getExecutor(env)).toBe(first);
  });
});
