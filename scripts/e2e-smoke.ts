import { existsSync } from "node:fs";
import ExcelJS from "exceljs";
import { and, eq } from "drizzle-orm";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { z } from "zod";
import { extractCode } from "../lib/ai/extract";
import { db, sqlClient } from "../lib/db";
import { bugTemplates, challenges, sessions, testCases } from "../lib/db/schema";
import { createShareLink } from "../lib/share/service";
import { preciseDebugPrompt, SYNTHETIC_PERSONAS } from "../lib/synthetic/personas";

/**
 * Hero-path smoke test against a running server:  E2E=1 pnpm e2e:smoke
 * Landing, candidate start through the real dialog, a specific prompt, a full
 * pass, the injected defect, a debug prompt, a pass, submit, the candidate
 * scorecard (Test Cases 30/30, Debug Test Cases 20/20), the evaluator
 * dashboard, compare with Priya, replay, the .xlsx export and the redacted
 * share page. The session is tagged synthetic and deleted at the end.
 * Needs mock AI on the server (MOCK_AI=true). BASE_URL defaults to
 * http://localhost:3000. Skipped unless E2E=1.
 */
const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const BUDGET_MS = 90_000;
const EMAIL = "e2e.smoke@synthetic.verdict";
const NAME = "E2E Smoke";
const PRIYA = SYNTHETIC_PERSONAS.find((persona) => persona.key === "priya");
const EXPORT_SHEETS = ["Summary", "Criteria", "Prompts", "Runs", "Tokens", "Integrity"];

const runResponseSchema = z.object({
  run: z.object({
    passedCount: z.number(),
    totalCount: z.number(),
    results: z.array(z.object({ visibility: z.string(), passed: z.boolean(), name: z.string().optional() })),
  }),
  phase: z.string(),
});

const runsListSchema = z.object({
  runs: z.array(z.object({ results: z.array(z.object({ visibility: z.string(), passed: z.boolean(), name: z.string().optional() })) })),
});

const scorecardResponseSchema = z.object({
  status: z.string(),
  scorecard: z
    .object({
      breakdown: z.object({ components: z.array(z.object({ key: z.string(), score: z.number(), max: z.number() })) }),
    })
    .nullable(),
});

const started = Date.now();
let stepCount = 0;

function step(label: string): void {
  stepCount += 1;
  console.log(`${String(stepCount).padStart(2)}. ${label.padEnd(56)} ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function findBrowser(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((candidate) => candidate && existsSync(candidate));
  if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH to a Chromium-based browser.");
  return found;
}

async function phaseOf(sessionId: string): Promise<string> {
  const [row] = await db.select({ phase: sessions.phase }).from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  return row?.phase ?? "missing";
}

async function waitForPhase(sessionId: string, phase: string, timeoutMs = 20_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if ((await phaseOf(sessionId)) === phase) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Session never reached ${phase} (still ${await phaseOf(sessionId)}).`);
}

/** POST /generate through the browser's cookies; retries once on the 2 s rate limit. */
async function prompt(context: BrowserContext, sessionId: string, text: string, code: string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await context.request.post(`${BASE_URL}/api/sessions/${sessionId}/generate`, {
      data: { prompt: text, code },
      timeout: 30_000,
    });
    if (response.status() === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2100));
      continue;
    }
    assert(response.ok(), `generate answered ${response.status()}: ${(await response.text()).slice(0, 200)}`);
    return response.text();
  }
  throw new Error("generate stayed rate limited");
}

async function run(context: BrowserContext, sessionId: string, code: string): Promise<z.infer<typeof runResponseSchema>> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await context.request.post(`${BASE_URL}/api/sessions/${sessionId}/run`, {
      data: { code },
      timeout: 60_000,
    });
    if (response.status() === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2100));
      continue;
    }
    assert(response.ok(), `run answered ${response.status()}: ${(await response.text()).slice(0, 200)}`);
    return runResponseSchema.parse(await response.json());
  }
  throw new Error("run stayed rate limited");
}

async function setPersona(context: BrowserContext, persona: "candidate" | "evaluator"): Promise<void> {
  await context.addCookies([{ name: "verdict_persona", value: persona, url: BASE_URL }]);
}

async function open(page: Page, path: string): Promise<void> {
  const response = await page.goto(`${BASE_URL}${path}`, { waitUntil: "load", timeout: 30_000 });
  assert(response && response.status() < 400, `${path} answered ${response?.status() ?? "nothing"}`);
}

async function deleteSmokeSessions(): Promise<void> {
  await db.delete(sessions).where(eq(sessions.candidateEmail, EMAIL));
}

async function main(): Promise<void> {
  if (process.env.E2E !== "1") {
    console.log("e2e:smoke skipped (set E2E=1 and start the server with MOCK_AI=true).");
    return;
  }
  assert(PRIYA, "Priya persona missing from lib/synthetic/personas.ts");
  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  assert(health, `Nothing is answering at ${BASE_URL}. Start the app first (pnpm build && pnpm start).`);

  const [lru] = await db.select().from(challenges).where(eq(challenges.slug, "lru-cache")).limit(1);
  assert(lru, 'Challenge "lru-cache" is not seeded. Run pnpm demo:reset.');
  const [priya] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.candidateEmail, PRIYA.email)).limit(1);
  assert(priya, "Priya's synthetic session is missing. Run pnpm demo:reset.");
  await deleteSmokeSessions();

  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: "light" });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let sessionId: string | null = null;

  try {
    await open(page, "/");
    await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 10_000 });
    step("Landing renders");

    await page.getByRole("button", { name: "Start a challenge" }).click();
    await page.waitForURL(`${BASE_URL}/candidate`, { timeout: 15_000 });
    const row = page.getByRole("row").filter({ hasText: lru.title });
    await row.getByRole("button", { name: "Start challenge" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(NAME);
    await dialog.getByLabel("Email (optional)").fill(EMAIL);
    const language = dialog.getByRole("combobox");
    if (!(await language.innerText()).includes("python")) {
      await language.click();
      await page.getByRole("option", { name: "python" }).click();
    }
    await dialog.getByRole("button", { name: "Start timed session" }).click();
    await page.waitForURL(/\/candidate\/session\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    sessionId = page.url().split("/").pop() ?? null;
    assert(sessionId, "no session id in the workspace URL");
    // Tag it like every synthetic session; the fixed seed keeps the injected defect the same on every run.
    await db.update(sessions).set({ isSynthetic: true, seed: PRIYA.seed }).where(eq(sessions.id, sessionId));
    step(`Candidate started ${lru.slug} / python (${sessionId.slice(0, 8)})`);

    const reply = await prompt(context, sessionId, PRIYA.firstPrompt, "");
    const code = extractCode(reply, "python");
    assert(code, "the specific prompt returned no python code block");
    step("Specific prompt returned code");

    const green = await run(context, sessionId, code);
    assert(green.run.totalCount === 8, `expected 8 tests, got ${green.run.totalCount}`);
    assert(green.run.passedCount === 8, `expected 8 of 8 passing, got ${green.run.passedCount}`);
    assert(green.phase === "tests_passing", `expected tests_passing, got ${green.phase}`);
    step("Run tests: 8 of 8 pass, phase tests_passing");

    await page.reload({ waitUntil: "load" });
    await page.getByRole("button", { name: "Continue to debugging phase" }).click({ timeout: 20_000 });
    await waitForPhase(sessionId, "bug_injected");
    const [injected] = await db.select({ code: sessions.currentCode }).from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    assert(injected?.code, "no injected code on the session");
    step("Defect injected through the PhaseCard");

    // What the candidate reads off the baseline run and the diff: failing public tests and the defect's area.
    const runsResponse = await context.request.get(`${BASE_URL}/api/sessions/${sessionId}/runs`);
    const baseline = runsListSchema.parse(await runsResponse.json()).runs[0];
    const failingPublic = (baseline?.results ?? [])
      .filter((result) => result.visibility === "public" && !result.passed && result.name)
      .map((result) => result.name ?? "");
    const [area] = await db
      .select({ keywords: bugTemplates.localizationKeywords })
      .from(bugTemplates)
      .innerJoin(sessions, eq(sessions.injectedBugTemplateId, bugTemplates.id))
      .where(eq(sessions.id, sessionId))
      .limit(1);
    const keywords = (area?.keywords ?? []).filter((word) => /^[A-Za-z0-9_]+$/.test(word));
    const debugPrompt = `Please fix the bug. ${preciseDebugPrompt(lru.functionSignature.python, { failingPublic, keywords })}`;
    const fixReply = await prompt(context, sessionId, debugPrompt, injected.code);
    const fixed = extractCode(fixReply, "python");
    assert(fixed, `the debug prompt returned no code: ${fixReply.slice(0, 120)}`);
    step("Debug prompt returned the fix");

    const resolved = await run(context, sessionId, fixed);
    assert(resolved.run.passedCount === resolved.run.totalCount, `debug run passed ${resolved.run.passedCount}/${resolved.run.totalCount}`);
    assert(resolved.phase === "debugging", `expected debugging, got ${resolved.phase}`);
    step(`Debug run: ${resolved.run.passedCount} of ${resolved.run.totalCount} pass`);

    await page.reload({ waitUntil: "load" });
    // The SessionBar trigger; a resolved-defect card offers a second "Submit".
    await page.locator('[data-slot="alert-dialog-trigger"]', { hasText: /^Submit$/ }).click({ timeout: 20_000 });
    await page.getByRole("button", { name: "Submit solution" }).click();
    await page.waitForURL(/\/submitted$/, { timeout: 20_000 });
    await waitForPhase(sessionId, "submitted");
    step("Submitted through the dialog");

    let components: Array<{ key: string; score: number; max: number }> = [];
    const until = Date.now() + 30_000;
    while (Date.now() < until) {
      const response = await context.request.get(`${BASE_URL}/api/sessions/${sessionId}/scorecard?audience=candidate`);
      const body = scorecardResponseSchema.parse(await response.json());
      if (body.status === "completed" && body.scorecard) {
        components = body.scorecard.breakdown.components;
        break;
      }
      assert(body.status !== "failed", "scoring failed");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const score = (key: string) => components.find((component) => component.key === key);
    assert(score("test_cases")?.score === 30, `Test Cases ${score("test_cases")?.score ?? "missing"}, expected 30`);
    assert(score("debug_test_cases")?.score === 20, `Debug Test Cases ${score("debug_test_cases")?.score ?? "missing"}, expected 20`);
    await open(page, `/candidate/session/${sessionId}/scorecard`);
    await page.locator('[aria-label="Test Cases 30 of 30"]').first().waitFor({ timeout: 15_000 });
    await page.locator('[aria-label="Debug Test Cases 20 of 20"]').first().waitFor({ timeout: 5_000 });
    step("Candidate scorecard: Test Cases 30/30, Debug 20/20");

    await setPersona(context, "evaluator");
    await open(page, "/evaluator");
    // Charts also ship a hidden data table with the same names, for print.
    await page.getByText(EMAIL, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15_000 });
    step("Evaluator dashboard lists the session");

    await open(page, `/evaluator/compare?ids=${sessionId},${priya.id}`);
    await page.getByText("Priya Natarajan").filter({ visible: true }).first().waitFor({ timeout: 15_000 });
    await page.getByText(NAME).filter({ visible: true }).first().waitFor({ timeout: 5_000 });
    step("Compare with Priya Natarajan renders");

    await open(page, `/evaluator/sessions/${sessionId}/replay`);
    // The replay opens at 00:00 with no code; the editor mounts at the first event that carries code.
    const editor = page.locator(".monaco-editor").first();
    for (let click = 0; click < 6 && !(await editor.isVisible()); click += 1) {
      await page.getByRole("button", { name: "Next event" }).click();
      await page.waitForTimeout(300);
    }
    await editor.waitFor({ timeout: 20_000 });
    step("Replay renders with Monaco");

    const exported = await context.request.get(`${BASE_URL}/api/export/sessions.xlsx?ids=${sessionId}`);
    assert(exported.ok(), `export answered ${exported.status()}`);
    const workbook = new ExcelJS.Workbook();
    const bytes = await exported.body();
    await workbook.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const sheetNames = workbook.worksheets.map((sheet) => sheet.name);
    assert(sheetNames.length === 6, `export has ${sheetNames.length} sheets: ${sheetNames.join(", ")}`);
    assert(EXPORT_SHEETS.every((name) => sheetNames.includes(name)), `export sheets: ${sheetNames.join(", ")}`);
    step(`Export has 6 sheets (${sheetNames.join(", ")})`);

    const share = await createShareLink(sessionId);
    assert(share, "could not create a share link");
    await open(page, `/s/${share.token}`);
    await page.locator('[aria-label="Test Cases 30 of 30"]').first().waitFor({ timeout: 15_000 });
    const html = await page.content();
    const [session] = await db.select({ templateId: sessions.injectedBugTemplateId }).from(sessions).where(eq(sessions.id, sessionId)).limit(1);
    assert(session?.templateId, "no injected template recorded");
    const [template] = await db
      .select({ key: bugTemplates.key, title: bugTemplates.title })
      .from(bugTemplates)
      .where(eq(bugTemplates.id, session.templateId))
      .limit(1);
    const hidden = await db
      .select({ name: testCases.name })
      .from(testCases)
      .where(and(eq(testCases.challengeId, lru.id), eq(testCases.visibility, "hidden")));
    const leaks = [template?.key, template?.title, ...hidden.map((test) => test.name)].filter(
      (value): value is string => Boolean(value) && html.includes(value as string),
    );
    assert(leaks.length === 0, `share page leaks: ${leaks.join(", ")}`);
    step(`Share page redacted (0 of ${hidden.length + 2} secrets present)`);

    assert(pageErrors.length === 0, `uncaught page errors: ${pageErrors.join(" | ")}`);
  } finally {
    await browser.close();
    if (sessionId) await db.delete(sessions).where(eq(sessions.id, sessionId));
    await deleteSmokeSessions();
  }

  const elapsed = Date.now() - started;
  step("E2E session deleted");
  assert(elapsed < BUDGET_MS, `smoke took ${(elapsed / 1000).toFixed(1)} s, budget ${BUDGET_MS / 1000} s`);
  console.log(`\ne2e:smoke  ${stepCount} steps passed in ${(elapsed / 1000).toFixed(1)} s`);
}

main()
  .then(async () => {
    await sqlClient.end({ timeout: 5 });
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error(`\ne2e:smoke  FAILED: ${error instanceof Error ? error.message : String(error)}`);
    await sqlClient.end({ timeout: 5 }).catch(() => {});
    process.exit(1);
  });
