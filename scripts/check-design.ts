import fs from "node:fs";
import path from "node:path";

/**
 * Fails when app/ or components/ break the Ledger design rules (docs/DESIGN.md):
 * no hex colors outside the token file, no large radii or heavy shadows, no
 * gradients or blur, no emoji, and no recharts import outside components/charts/. Run as `pnpm check:design`; part of `pnpm lint`.
 */
const ROOTS = ["app", "components"];
const TOKEN_FILES = new Set([path.normalize("app/globals.css")]);
const EXTENSIONS = /\.(tsx|ts|css|mdx)$/;

const RULES: Array<{ name: string; pattern: RegExp }> = [
  { name: "hex color", pattern: /#[0-9a-fA-F]{3,8}\b(?![\w-])/ },
  { name: "rounded-xl/2xl/3xl", pattern: /\brounded(?:-[a-z]+)?-(?:xl|2xl|3xl)\b/ },
  { name: "shadow-md/lg/xl", pattern: /\bshadow-(?:md|lg|xl|2xl)\b/ },
  { name: "gradient", pattern: /\bbg-(?:gradient|linear|radial|conic)-|(?:linear|radial|conic)-gradient\(/ },
  { name: "backdrop blur", pattern: /\bbackdrop-blur|\bsupports-backdrop-filter/ },
  { name: "Tailwind palette color", pattern: /\b(?:bg|text|border|ring|fill|stroke)-(?:zinc|slate|gray|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d/ },
  { name: "emoji", pattern: /\p{Extended_Pictographic}/u },
];

/** The only file allowed a radial-gradient: the landing page ambient layer. */
function isAmbient(file: string): boolean {
  return path.normalize(file).endsWith(path.normalize("components/landing/Ambient.tsx"));
}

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
    // A literal "#" inside an href or an anchor is not a color.
    const scrubbed = text.replace(/href=["']#[^"']*["']/g, "").replace(/&#\d+;/g, "");
    for (const rule of RULES) {
      if (rule.name === "gradient" && /radial-gradient\(/.test(scrubbed) && isAmbient(file) && !/(?:linear|conic)-gradient\(|\bbg-/.test(scrubbed)) continue;
      if (rule.pattern.test(scrubbed)) {
        found.push({ file, line: index + 1, rule: rule.name, text: text.trim().slice(0, 100) });
      }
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
      if (!TOKEN_FILES.has(path.normalize(full))) out.push(full);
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
    console.log("check:design  ok  no hex colors, palette classes, large radii, heavy shadows, gradients, blur, emoji or stray recharts imports");
  } else {
    for (const v of violations) console.error(`${v.file}:${v.line}  ${v.rule}  ${v.text}`);
    console.error(`check:design  ${violations.length} violation(s)`);
    process.exit(1);
  }
}
