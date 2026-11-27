// Copies Monaco's prebuilt AMD bundle into public/monaco so the editor loads
// from the app origin instead of a CDN. Safe to run repeatedly.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "monaco-editor", "min", "vs");
const target = join(root, "public", "monaco", "vs");

if (!existsSync(source)) {
  console.error(
    "monaco-editor is not installed. Run pnpm install, then re-run this script.",
  );
  process.exit(1);
}
if (existsSync(join(target, "loader.js"))) {
  process.exit(0);
}
mkdirSync(dirname(target), { recursive: true });
cpSync(source, target, { recursive: true });
console.log("Copied monaco-editor/min/vs to public/monaco/vs");
