import { existsSync, readFileSync } from "node:fs";
import { generateText } from "ai";
import { and, eq, ilike } from "drizzle-orm";
import { buildMockResponseText } from "../lib/ai/mock";
import { extractCode } from "../lib/ai/extract";
import { loadMockFixture } from "../lib/ai/fixture";
import { getModel, googleApiKey, googleModelId, resolveProviderName } from "../lib/ai/providers";
import { db, sqlClient } from "../lib/db";
import { challenges, scorecards, sessions, testCases, type JsonValue } from "../lib/db/schema";
import { validateEnv } from "../lib/env";
import { getExecutor } from "../lib/execution";
import { runTests } from "../lib/execution/runner";
import { executorHealth } from "../lib/health/executor";
import { HEAP_WARN_MB, heapStatus } from "../lib/health/heap";

/**
 * Is the demo ready?  pnpm demo:check
 * Env, database, interpreters, one local execution, one mock generation, a
 * 20-token live call when Gemini is configured, /api/health, and the seeded
 * counts. Prints a pass/fail table and exits non-zero when a check fails. The
 * live call is a warning only: the fix is MOCK_AI=true.
 */
const BASE_URL = (process.env.DEMO_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const EXPECTED_PUBLISHED = 3;
const EXPECTED_SYNTHETIC = 5;

type Status = "pass" | "fail" | "warn";
type Row = { check: string; status: Status; detail: string };
const rows: Row[] = [];

async function check(name: string, body: () => Promise<{ status?: Status; detail: string }>): Promise<void> {
  try {
    const result = await body();
    rows.push({ check: name, status: result.status ?? "pass", detail: result.detail });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    rows.push({ check: name, status: "fail", detail: message.split("\n")[0]?.slice(0, 160) ?? "failed" });
  }
}

function args(input: JsonValue): JsonValue[] {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Array.isArray(input.args) ? input.args : [];
}

/** Finds `total` on the first object that mentions Priya; tolerant of the trace's exact shape. */
function findPriyaTotal(node: unknown): number | null {
  if (typeof node !== "object" || node === null) return null;
  const record = node as Record<string, unknown>;
  const mentionsPriya = Object.values(record).some((value) => typeof value === "string" && value.toLowerCase().startsWith("priya"));
  if (mentionsPriya && typeof record.total === "number") return record.total;
  for (const value of Object.values(record)) {
    const found = findPriyaTotal(value);
    if (found !== null) return found;
  }
  return null;
}

async function lruWithTests() {
  const [challenge] = await db.select().from(challenges).where(eq(challenges.slug, "lru-cache"));
  if (!challenge) throw new Error("challenge lru-cache not found; run pnpm db:seed");
  const tests = await db.select().from(testCases).where(eq(testCases.challengeId, challenge.id));
  return { challenge, tests };
}

async function main() {
  await check("Environment valid", async () => {
    const result = validateEnv(process.env);
    if (!result.ok) throw new Error(result.issues.map((issue) => `${issue.name} ${issue.message}`).join("; "));
    return { detail: `AI_PROVIDER=${resolveProviderName()}, MOCK_AI=${process.env.MOCK_AI ?? "unset"}` };
  });

  await check("Database reachable", async () => {
    await sqlClient`select 1`;
    return { detail: "select 1 ok" };
  });

  await check("Python and Node resolve", async () => {
    const health = executorHealth();
    if (health.kind === "piston") return { detail: "executor is Piston; interpreters live in the container" };
    if (!health.pythonResolved || !health.nodeResolved) {
      throw new Error(`python ${health.pythonResolved ? "ok" : "missing"}, node ${health.nodeResolved ? "ok" : "missing"}`);
    }
    return { detail: "python and node found" };
  });

  await check("Local execution passes", async () => {
    const { challenge, tests } = await lruWithTests();
    const source = await loadMockFixture(challenge.id, "python");
    if (!source) throw new Error("no python reference for lru-cache");
    const run = await runTests({
      language: "python",
      code: source.cleanCode,
      entryName: challenge.functionSignature.python,
      testCases: tests.map((t) => ({ id: t.id, name: t.name, visibility: t.visibility, weight: t.weight, args: args(t.inputJson), expected: t.expectedJson })),
      executor: getExecutor(),
    });
    if (run.passedCount !== run.totalCount) throw new Error(`reference passed ${run.passedCount}/${run.totalCount}`);
    return { detail: `lru-cache reference ${run.passedCount}/${run.totalCount} in ${run.durationMs} ms` };
  });

  await check("Mock generate returns a code block", async () => {
    const { challenge } = await lruWithTests();
    const fixture = await loadMockFixture(challenge.id, "python");
    if (!fixture) throw new Error("no mock fixture for lru-cache");
    const text = buildMockResponseText("Write the solution with the edge cases handled", fixture);
    const code = extractCode(text, "python");
    if (!code) throw new Error("mock response had no python code block");
    return { detail: `${code.split("\n").length} lines of python` };
  });

  if ((process.env.AI_PROVIDER ?? "").trim().toLowerCase() === "google" && googleApiKey()) {
    await check("Gemini models exist", async () => {
      const wanted = (["generate", "grade", "summarize"] as const).map((purpose) => googleModelId(purpose));
      const started = Date.now();
      const available = new Set<string>();
      let pageToken = "";
      do {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${pageToken ? `&pageToken=${pageToken}` : ""}`;
        const response = await fetch(url, {
          headers: { "x-goog-api-key": googleApiKey() },
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error(`models list answered ${response.status}`);
        const body = (await response.json()) as { models?: Array<{ name: string }>; nextPageToken?: string };
        for (const model of body.models ?? []) available.add(model.name.replace(/^models\//, ""));
        pageToken = body.nextPageToken ?? "";
      } while (pageToken);
      const latency = Date.now() - started;
      const missing = [...new Set(wanted)].filter((id) => !available.has(id));
      const ids = `generate ${wanted[0]}, grade ${wanted[1]}, summarize ${wanted[2]}`;
      if (missing.length > 0) throw new Error(`missing on this key: ${missing.join(", ")} (${ids})`);
      return { detail: `${ids}; listed in ${latency} ms` };
    });
  }

  const live = resolveProviderName() === "google" && !["true", "1"].includes((process.env.MOCK_AI ?? "").toLowerCase());
  if (live) {
    await check("Gemini live call (20 tokens)", async () => {
      if (!googleApiKey()) return { status: "warn", detail: "no Google key; set MOCK_AI=true for the demo" };
      const started = Date.now();
      try {
        const resolved = getModel({ purpose: "grade" });
        const result = await generateText({
          model: resolved.model,
          prompt: "Reply with the single word: ready",
          maxOutputTokens: 20,
          abortSignal: AbortSignal.timeout(15_000),
        });
        return { detail: `${resolved.modelId} answered in ${Date.now() - started} ms (${result.usage.totalTokens ?? "?"} tokens)` };
      } catch (error) {
        const message = error instanceof Error ? error.message.split("\n")[0] : "error";
        return { status: "warn", detail: `${message?.slice(0, 100)}; set MOCK_AI=true for the demo` };
      }
    });
  }

  await check("/api/health ok", async () => {
    const response = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!response) throw new Error(`no server at ${BASE_URL}; start it with pnpm dev`);
    const body = (await response.json()) as { status: string; failing?: string[] };
    if (body.status === "down") throw new Error(`health is down: ${(body.failing ?? []).join(", ")}`);
    if (body.status !== "ok") return { status: "warn", detail: `health is ${body.status}: ${(body.failing ?? []).join(", ")}` };
    return { detail: `${BASE_URL} status ok` };
  });

  await check("Dev server heap", async () => {
    const response = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!response) throw new Error(`no server at ${BASE_URL}; start it with pnpm dev`);
    const body = (await response.json()) as { heapUsedMb?: number };
    if (typeof body.heapUsedMb !== "number") throw new Error("/api/health has no heapUsedMb; restart the server");
    if (heapStatus(body.heapUsedMb) === "warn") {
      return {
        status: "warn",
        detail: `${body.heapUsedMb} MB used, above ${HEAP_WARN_MB} MB; restart: Ctrl+C, pnpm dev, reload`,
      };
    }
    return { detail: `${body.heapUsedMb} MB used (warns above ${HEAP_WARN_MB} MB)` };
  });

  await check(`Published challenges = ${EXPECTED_PUBLISHED}`, async () => {
    const rowsFound = await db.select({ id: challenges.id }).from(challenges).where(eq(challenges.isPublished, true));
    if (rowsFound.length !== EXPECTED_PUBLISHED) throw new Error(`found ${rowsFound.length}; run pnpm demo:reset`);
    return { detail: `${rowsFound.length} published` };
  });

  await check(`Synthetic sessions = ${EXPECTED_SYNTHETIC}`, async () => {
    const found = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.isSynthetic, true));
    if (found.length !== EXPECTED_SYNTHETIC) throw new Error(`found ${found.length}; run pnpm demo:reset`);
    return { detail: `${found.length} synthetic sessions` };
  });

  await check("Landing trace fresh", async () => {
    const file = "lib/landing/trace.json";
    if (!existsSync(file)) throw new Error(`${file} missing; run pnpm landing:trace`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      throw new Error(`${file} is not valid JSON; run pnpm landing:trace`);
    }
    const traceTotal = findPriyaTotal(parsed);
    if (traceTotal === null) throw new Error("trace has no Priya total; run pnpm landing:trace");
    const [row] = await db
      .select({ total: scorecards.total })
      .from(scorecards)
      .innerJoin(sessions, eq(sessions.id, scorecards.sessionId))
      .where(and(eq(sessions.isSynthetic, true), ilike(sessions.candidateName, "priya%")));
    if (!row) throw new Error("no Priya scorecard in the database; run pnpm demo:reset");
    if (row.total !== traceTotal) throw new Error(`trace Priya total ${traceTotal} but database ${row.total}; run pnpm landing:trace`);
    return { detail: `Priya total ${row.total} matches the trace` };
  });

  const width = Math.max(...rows.map((row) => row.check.length));
  console.log("");
  for (const row of rows) {
    console.log(`${row.status.toUpperCase().padEnd(4)}  ${row.check.padEnd(width)}  ${row.detail}`);
  }
  const failed = rows.filter((row) => row.status === "fail").length;
  const warned = rows.filter((row) => row.status === "warn").length;
  console.log(`\ndemo:check  ${rows.length - failed - warned} passed, ${warned} warning${warned === 1 ? "" : "s"}, ${failed} failed`);
  await sqlClient.end({ timeout: 5 });
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
