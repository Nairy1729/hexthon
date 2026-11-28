import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { eq } from "drizzle-orm";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { db } from "../lib/db";
import { challenges, sessions } from "../lib/db/schema";
import { createShareLink } from "../lib/share/service";
import { SYNTHETIC_PERSONAS } from "../lib/synthetic/personas";
import { createDebuggingSession, listSyntheticSessionIds } from "../lib/synthetic/run";

/**
 * Screenshots of every screen, per persona, size and theme:
 *   pnpm shots [--session <id>] [--base http://localhost:3000]
 * A dev or production server must be running. Output goes to .screenshots/
 * (git-ignored) as <route>-<persona>-<size>-<theme>.png. Exits 1 when any page
 * logs a console error.
 *
 * Session routes use the first synthetic candidate (Priya) unless --session is
 * given. Flags: --a11y runs axe-core on every page at 1366x768, light and dark, and
 * fails on any serious or critical violation; --readme copies the six README
 * screenshots to docs/screenshots. Every page at 1366 (and the compare page at
 * 1100) fails if it scrolls horizontally. The workspace shots need a session in the debugging phase, and the
 * five synthetic sessions are all closed, so a temporary synthetic session is
 * driven there through the real engine and deleted again before the closed
 * views are shot. Pass --session to skip that and shoot your own session.
 */
type PersonaName = "candidate" | "evaluator" | "admin";

const SIZES = [
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1920x1080", width: 1920, height: 1080 },
] as const;
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

const OUT_DIR = path.resolve(process.cwd(), ".screenshots");
const SETTLE_MS = 500;

type Shot = {
  /** File name stem and the route label in the log. */
  name: string;
  persona: PersonaName;
  url: (ids: Ids) => string;
  /** Runs after the page loaded and before the picture. */
  prepare?: (page: Page) => Promise<void>;
  /** Wait for this selector before shooting, when the page has a heavy widget. */
  ready?: string;
  /** The HTTP status that is correct for this page; 404 for the not-found page. */
  status?: number;
  /** A narrower width that must not scroll horizontally either, checked on the 1366 pass. */
  narrowWidth?: number;
};

type Ids = { session: string; second: string; challenge: string; token: string };

function argValue(flag: string): string | undefined {
  const at = process.argv.indexOf(flag);
  return at >= 0 ? process.argv[at + 1] : undefined;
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
  if (!found) {
    throw new Error("No Chrome or Edge found. Set CHROME_PATH to a Chromium-based browser.");
  }
  return found;
}

async function openHistory(page: Page) {
  // The button's name also carries its Ctrl+H hint.
  await page.getByRole("button", { name: /^History\b/ }).click();
  await page.getByRole("heading", { name: "History" }).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(600);
}

async function openSavings(page: Page) {
  await page.getByRole("button", { name: "Details", exact: true }).first().click();
  await page.getByText("Token savings").first().waitFor({ timeout: 10_000 });
  await page.waitForTimeout(300);
}

/** The replay opens at 00:00 with no code; step to the first debug prompt so the editor and transcript are filled. */
async function advanceReplay(page: Page) {
  for (let click = 0; click < 5; click += 1) {
    await page.getByRole("button", { name: "Next event" }).click();
    await page.waitForTimeout(150);
  }
  await page.waitForSelector(".monaco-editor", { timeout: 15_000 });
  await page.waitForTimeout(600);
}

const WORKSPACE_SHOTS: Shot[] = [
  {
    name: "candidate-session",
    persona: "candidate",
    url: (ids) => `/candidate/session/${ids.session}`,
    ready: ".monaco-editor",
  },
  {
    name: "candidate-session-history",
    persona: "candidate",
    url: (ids) => `/candidate/session/${ids.session}`,
    ready: ".monaco-editor",
    prepare: openHistory,
  },
  {
    name: "candidate-session-savings",
    persona: "candidate",
    url: (ids) => `/candidate/session/${ids.session}`,
    ready: ".monaco-editor",
    prepare: openSavings,
  },
];

const OTHER_SHOTS: Shot[] = [
  { name: "home", persona: "candidate", url: () => "/?trace=final" },
  { name: "home", persona: "evaluator", url: () => "/?trace=final" },
  { name: "home", persona: "admin", url: () => "/?trace=final" },
  { name: "candidate", persona: "candidate", url: () => "/candidate" },
  {
    name: "candidate-scorecard",
    persona: "candidate",
    url: (ids) => `/candidate/session/${ids.session}/scorecard`,
  },
  {
    name: "candidate-scorecard",
    persona: "evaluator",
    url: (ids) => `/candidate/session/${ids.session}/scorecard`,
  },
  { name: "evaluator", persona: "evaluator", url: () => "/evaluator" },
  {
    name: "evaluator-compare",
    persona: "evaluator",
    url: (ids) => `/evaluator/compare?ids=${ids.session},${ids.second}`,
    narrowWidth: 1100,
  },
  {
    name: "evaluator-replay",
    persona: "evaluator",
    url: (ids) => `/evaluator/sessions/${ids.session}/replay`,
    prepare: advanceReplay,
  },
  { name: "share", persona: "candidate", url: (ids) => `/s/${ids.token}` },
  { name: "not-found", persona: "candidate", url: () => "/no-such-route", status: 404 },
  { name: "admin-new", persona: "admin", url: () => "/admin/challenges/new" },
  {
    name: "admin-edit-details",
    persona: "admin",
    url: (ids) => `/admin/challenges/${ids.challenge}/edit?tab=details`,
  },
  {
    name: "admin-edit-reference",
    persona: "admin",
    url: (ids) => `/admin/challenges/${ids.challenge}/edit?tab=reference`,
    ready: ".monaco-editor",
  },
  {
    name: "admin-edit-rubric",
    persona: "admin",
    url: (ids) => `/admin/challenges/${ids.challenge}/edit?tab=rubric`,
  },
  {
    name: "evaluator-session",
    persona: "evaluator",
    url: (ids) => `/evaluator/sessions/${ids.session}`,
  },
  { name: "admin-challenges", persona: "admin", url: () => "/admin/challenges" },
  {
    name: "admin-edit-tests",
    persona: "admin",
    url: (ids) => `/admin/challenges/${ids.challenge}/edit?tab=tests`,
  },
  {
    name: "admin-edit-bugs",
    persona: "admin",
    url: (ids) => `/admin/challenges/${ids.challenge}/edit?tab=bugs`,
    ready: "button:has-text('Add template')",
  },
];

type Failure = { file: string; messages: string[] };

const A11Y = process.argv.includes("--a11y");
const README = process.argv.includes("--readme");
const BLOCKING = new Set(["serious", "critical"]);

async function shoot(
  context: BrowserContext,
  base: string,
  shot: Shot,
  ids: Ids,
  size: (typeof SIZES)[number],
  theme: Theme,
): Promise<Failure | null> {
  const file = `${shot.name}-${shot.persona}-${size.name}-${theme}.png`;
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`uncaught: ${error.message}`));
  try {
    const response = await page.goto(new URL(shot.url(ids), base).toString(), {
      waitUntil: "load",
      timeout: 60_000,
    });
    const expected = shot.status ?? 200;
    if (shot.status !== undefined) {
      // Chromium logs a console error for every 4xx subresource, including the page itself.
      const at = errors.findIndex((entry) => entry.startsWith("console: Failed to load resource"));
      if (at >= 0) errors.splice(at, 1);
    }
    if (!response || (shot.status === undefined ? response.status() >= 400 : response.status() !== expected)) {
      errors.push(`http: ${response?.status() ?? "no response"}`);
    }
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    if (shot.ready) {
      await page.waitForSelector(shot.ready, { timeout: 15_000 }).catch(() => {
        errors.push(`timeout: "${shot.ready}" never appeared`);
      });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(SETTLE_MS);
    if (shot.prepare) await shot.prepare(page);
    // The Next dev overlay shows "N issues" for hydration warnings and runtime errors.
    const overlayIssues = await page.evaluate(() => {
      const root = document.querySelector("nextjs-portal")?.shadowRoot;
      if (!root) return 0;
      for (const element of Array.from(root.querySelectorAll("*"))) {
        if (element.tagName === "STYLE" || element.children.length > 0) continue;
        const match = /^(\d+)\s+issues?$/i.exec((element.textContent ?? "").trim());
        if (match) return Number(match[1]);
      }
      return 0;
    });
    if (overlayIssues > 0) errors.push(`overlay: Next dev overlay shows ${overlayIssues} issue${overlayIssues === 1 ? "" : "s"}`);
    if (size.width === 1366) {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) errors.push(`layout: page scrolls horizontally by ${overflow}px at 1366x768`);
      if (shot.narrowWidth) {
        await page.setViewportSize({ width: shot.narrowWidth, height: size.height });
        await page.waitForTimeout(300);
        const narrow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (narrow > 0) errors.push(`layout: page scrolls horizontally by ${narrow}px at ${shot.narrowWidth}x${size.height}`);
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.waitForTimeout(300);
      }
    }
    if (A11Y) {
      const result = await new AxeBuilder({ page }).analyze();
      for (const violation of result.violations.filter((item) => BLOCKING.has(item.impact ?? ""))) {
        const html = (violation.nodes[0]?.html ?? "").replace(/\s+/g, " ");
        errors.push(`axe ${violation.impact}: ${violation.id} (${violation.nodes.length} nodes) ${html.slice(0, 200)}`);
      }
    }
    await page.screenshot({ path: path.join(OUT_DIR, file), fullPage: false });
  } catch (error) {
    errors.push(`script: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await page.close();
  }
  return errors.length > 0 ? { file, messages: errors } : null;
}

async function runShots(
  browser: Browser,
  base: string,
  shots: Shot[],
  ids: Ids,
): Promise<{ taken: number; failures: Failure[] }> {
  const failures: Failure[] = [];
  let taken = 0;
  const personas = [...new Set(shots.map((shot) => shot.persona))];
  for (const persona of personas) {
    for (const size of A11Y ? SIZES.filter((entry) => entry.width === 1366) : SIZES) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          colorScheme: theme,
        });
        await context.addCookies([
          { name: "verdict_persona", value: persona, url: base },
        ]);
        // next-themes reads this key before first paint, so the class is right from the start.
        await context.addInitScript((value) => {
          try {
            window.localStorage.setItem("theme", value);
          } catch {
            // Storage is unavailable on about:blank; the real page sets it.
          }
        }, theme);
        for (const shot of shots.filter((entry) => entry.persona === persona)) {
          const failure = await shoot(context, base, shot, ids, size, theme);
          taken += 1;
          if (failure) {
            failures.push(failure);
            console.log(`  FAIL ${failure.file}`);
          } else {
            console.log(`  ok   ${shot.name}-${persona}-${size.name}-${theme}.png`);
          }
        }
        await context.close();
      }
    }
  }
  return { taken, failures };
}

async function main() {
  const base = argValue("--base") ?? process.env.SHOTS_BASE_URL ?? "http://localhost:3000";
  const sessionArg = argValue("--session");

  try {
    await fetch(new URL("/api/health", base));
  } catch {
    throw new Error(`Nothing is answering at ${base}. Start the app first (pnpm dev), or pass --base.`);
  }

  const [lru] = await db
    .select({ id: challenges.id })
    .from(challenges)
    .where(eq(challenges.slug, "lru-cache"))
    .limit(1);
  if (!lru) throw new Error('Challenge "lru-cache" is not seeded. Run pnpm db:seed.');

  let closedSession = sessionArg;
  if (!closedSession) {
    const first = SYNTHETIC_PERSONAS[0];
    const [row] = first
      ? await db
          .select({ id: sessions.id })
          .from(sessions)
          .where(eq(sessions.candidateEmail, first.email))
          .limit(1)
      : [];
    closedSession = row?.id ?? (await listSyntheticSessionIds())[0];
  }
  if (!closedSession) {
    throw new Error("No synthetic session found. Run pnpm seed:candidates first, or pass --session <id>.");
  }

  const synthetic = await listSyntheticSessionIds();
  const secondSession = synthetic.find((id) => id !== closedSession) ?? closedSession;
  const share = await createShareLink(closedSession);
  if (!share) throw new Error("Could not create a share link: the session has no completed scorecard.");

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });
  const failures: Failure[] = [];
  let taken = 0;
  try {
    let debugSession = sessionArg;
    let temporary = false;
    if (!debugSession) {
      console.log("Driving a temporary synthetic session to the debugging phase...");
      debugSession = await createDebuggingSession();
      temporary = true;
    }
    try {
      console.log(`Workspace shots (session ${debugSession}):`);
      const first = await runShots(browser, base, WORKSPACE_SHOTS, {
        session: debugSession,
        second: secondSession,
        challenge: lru.id,
        token: share.token,
      });
      taken += first.taken;
      failures.push(...first.failures);
    } finally {
      if (temporary) {
        await deleteTemporary(debugSession);
      }
    }

    console.log(`Other routes (session ${closedSession}):`);
    const second = await runShots(browser, base, OTHER_SHOTS, {
      session: closedSession,
      second: secondSession,
      challenge: lru.id,
      token: share.token,
    });
    taken += second.taken;
    failures.push(...second.failures);
  } finally {
    await browser.close();
  }

  console.log(`\n${taken - failures.length} of ${taken} screenshots written to ${OUT_DIR}`);
  if (README) copyReadmeShots();
  if (failures.length > 0) {
    console.error(`\n${failures.length} screenshot${failures.length === 1 ? "" : "s"} had errors:`);
    for (const failure of failures) {
      console.error(`  ${failure.file}`);
      for (const message of failure.messages) console.error(`    ${message}`);
    }
    process.exit(1);
  }
}

/** The six pictures the README embeds: 1366x768, light. */
function copyReadmeShots() {
  const picks: Array<[string, string]> = [
    ["home-candidate", "landing"],
    ["candidate-session-candidate", "workspace"],
    ["candidate-scorecard-evaluator", "scorecard"],
    ["evaluator-evaluator", "dashboard"],
    ["evaluator-compare-evaluator", "compare"],
    ["evaluator-replay-evaluator", "replay"],
  ];
  const target = path.resolve(process.cwd(), "docs", "screenshots");
  mkdirSync(target, { recursive: true });
  for (const [from, to] of picks) {
    copyFileSync(path.join(OUT_DIR, `${from}-1366x768-light.png`), path.join(target, `${to}.png`));
  }
  console.log(`README screenshots copied to ${target}`);
}

/** Removes the temporary debugging session, leaving the five synthetic candidates. */
async function deleteTemporary(sessionId: string) {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });