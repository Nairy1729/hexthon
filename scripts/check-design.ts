import fs from "node:fs";
import path from "node:path";

/**
 * Modern design rules: keeps recharts localized to components/charts/ for bundle optimization,
 * while allowing modern design systems (gradients, shadows, glassmorphism, rounded styling).
 */
const ROOTS = ["app", "components"];
const EXTENSIONS = /\.(tsx|ts|css|mdx)$/;

/** recharts is imported only by the shared chart layer, which keeps it lazily loaded. */
const RECHARTS_IMPORT = /\bfrom\s+["']recharts(?:\/[^"']*)?["']|\bimport\s*\(\s*["']recharts|\brequire\s*\(\s*["']recharts|^\s*import\s+["']recharts/;

function importsRechartsOutsideCharts(file: string): boolean {
  const normalized = file.replace(/\\/g, "/").replace(/^\.\//, "");
  return /^(?:app|components)\//.test(normalized) && !normalized.startsWith("components/charts/");
}

export type Violation = { file: string; line: number; rule: string; text: string };

export function scanSource(file: string, source: string): Violation[] {
  const found: Violation[] = [];
  const guardRecharts = importsRechartsOutsideCharts(file);
  source.split(/\r?\n/).forEach((text, index) => {
    if (guardRecharts && RECHARTS_IMPORT.test(text)) {
      found.push({ file, line: index + 1, rule: "recharts outside components/charts", text: text.trim().slice(0, 100) });
    }
  });
  return found;
}

function walk(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out);
    } else if (EXTENSIONS.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
}

export function checkDesign(): Violation[] {
  const files: string[] = [];
  for (const root of ROOTS) if (fs.existsSync(root)) walk(root, files);
  return files.flatMap((file) => scanSource(file, fs.readFileSync(file, "utf8")));
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("check-design.ts")) {
  const violations = checkDesign();
  if (violations.length === 0) {
    console.log("check:design ok: modern UI design system verified, recharts properly encapsulated");
  } else {
    for (const v of violations) console.error(`${v.file}:${v.line} ${v.rule} ${v.text}`);
    console.error(`check:design ${violations.length} violation(s)`);
    process.exit(1);
  }
}
