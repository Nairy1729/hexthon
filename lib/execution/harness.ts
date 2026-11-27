export const RESULT_MARKER = "__VERDICT_RESULT__";

const ENTRY_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type ExecutionLanguage = "python" | "javascript";

export function buildProgram(
  language: ExecutionLanguage,
  candidateCode: string,
  entryName: string,
): string {
  if (!ENTRY_NAME.test(entryName)) {
    throw new Error(`Invalid entry name: ${entryName}`);
  }
  const source = candidateCode.endsWith("\n")
    ? candidateCode
    : `${candidateCode}\n`;
  const runner =
    language === "python"
      ? pythonRunner(entryName)
      : javascriptRunner(entryName);
  return `${source}\n${runner}`;
}

export function parseResult(stdout: string): { ok: boolean; value: unknown } {
  const lines = stdout.split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (!line.startsWith(RESULT_MARKER)) continue;
    try {
      return { ok: true, value: JSON.parse(line.slice(RESULT_MARKER.length)) };
    } catch {
      return { ok: false, value: null };
    }
  }
  return { ok: false, value: null };
}

function pythonRunner(entryName: string): string {
  return `import json
import sys

_verdict_raw = sys.stdin.read()
_verdict_payload = json.loads(_verdict_raw if _verdict_raw.strip() else "{}")
_verdict_args = _verdict_payload.get("args", [])
_verdict_result = ${entryName}(*_verdict_args)
if _verdict_result is None:
    _verdict_encoded = "null"
else:
    _verdict_encoded = json.dumps(_verdict_result, sort_keys=True)
print("${RESULT_MARKER}" + _verdict_encoded, flush=True)
`;
}

function javascriptRunner(entryName: string): string {
  return `;(() => {
  const fs = require("fs");
  const payload = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
  const args = Array.isArray(payload.args) ? payload.args : [];
  const result = ${entryName}(...args);
  const encoded = JSON.stringify(result, (_key, value) => {
    if (value === undefined) return null;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const sorted = {};
      for (const key of Object.keys(value).sort()) {
        sorted[key] = value[key];
      }
      return sorted;
    }
    return value;
  });
  process.stdout.write("${RESULT_MARKER}" + (encoded === undefined ? "null" : encoded) + "\\n");
})();
`;
}
