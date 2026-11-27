import { applyTransform } from "../lib/bugs/transform";
import { seedChallenges } from "../lib/db/seed/index";
import { deepEqualJson } from "../lib/execution/compare";
import { buildProgram, parseResult } from "../lib/execution/harness";
import {
  pythonMissingMessage,
  resolvePythonCommand,
  runLocal,
  type RunResult,
} from "../lib/execution/local";
import type { JsonValue } from "../lib/db/schema";

type TableRow = {
  challenge: string;
  language: string;
  passed: string;
  detail: string;
};

type SeedLanguage = "python" | "javascript";

async function main(): Promise<number> {
  let pythonCommand: string;
  try {
    pythonCommand = resolvePythonCommand();
  } catch {
    console.error(pythonMissingMessage);
    return 1;
  }
  console.log(`python: ${pythonCommand}`);

  const rows: TableRow[] = [];
  const errors: string[] = [];

  for (const challenge of seedChallenges) {
    for (const language of ["python", "javascript"] as const) {
      const solution = challenge.referenceSolutions.find(
        (item) => item.language === language,
      );
      const entryName = challenge.functionSignature[language];
      if (!solution) {
        errors.push(`${challenge.slug} ${language} has no reference solution`);
        continue;
      }
      const program = buildProgram(language, solution.code, entryName);
      let passed = 0;
      for (const testCase of challenge.testCases) {
        const outcome = await runCase(
          language,
          program,
          testCase.inputJson,
          testCase.expectedJson,
        );
        if (outcome.ok) {
          passed += 1;
        } else {
          errors.push(
            `${challenge.slug} ${language} reference ${testCase.name} failed: ${outcome.detail}`,
          );
        }
      }
      const passedLabel = `${passed}/${challenge.testCases.length}`;

      const templates = challenge.bugTemplates.filter(
        (item) => item.language === language,
      );
      for (const template of templates) {
        const transformed = applyTransform(solution.code, template.transform);
        if (!transformed.applied) {
          errors.push(
            `${challenge.slug} ${language} ${template.key} did not apply`,
          );
          rows.push({
            challenge: challenge.slug,
            language,
            passed: passedLabel,
            detail: `${template.key} -> not applied`,
          });
          continue;
        }
        if (template.key === "generic_comparison_flip") {
          rows.push({
            challenge: challenge.slug,
            language,
            passed: passedLabel,
            detail: `${template.key} -> applied`,
          });
          continue;
        }
        const buggy = buildProgram(language, transformed.code, entryName);
        const failing: string[] = [];
        for (const testCase of challenge.testCases) {
          const outcome = await runCase(
            language,
            buggy,
            testCase.inputJson,
            testCase.expectedJson,
          );
          if (!outcome.ok) failing.push(testCase.name);
        }
        for (const name of template.targetTestNames) {
          if (!failing.includes(name)) {
            errors.push(
              `${challenge.slug} ${language} ${template.key} expected ${name} to fail`,
            );
          }
        }
        if (failing.length === 0) {
          errors.push(
            `${challenge.slug} ${language} ${template.key} failed no tests`,
          );
        }
        rows.push({
          challenge: challenge.slug,
          language,
          passed: passedLabel,
          detail: `${template.key} -> ${failing.join(", ")}`,
        });
      }
    }
  }

  printTable(rows);
  if (errors.length > 0) {
    console.error(`\n${errors.length} assertion failure(s):`);
    for (const error of errors) console.error(`- ${error}`);
    return 1;
  }
  return 0;
}

async function runCase(
  language: SeedLanguage,
  program: string,
  inputJson: { args: JsonValue[] },
  expectedJson: JsonValue,
): Promise<{ ok: boolean; detail: string }> {
  let result: RunResult;
  try {
    result = await runLocal({
      language,
      program,
      stdin: JSON.stringify(inputJson),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, detail: message };
  }
  const parsed = parseResult(result.stdout);
  const actual = parsed.ok ? parsed.value : null;
  const ok =
    !result.timedOut && parsed.ok && deepEqualJson(actual, expectedJson);
  if (ok) return { ok: true, detail: "" };
  return {
    ok: false,
    detail: `expected ${preview(expectedJson)} actual ${preview(actual)} exit ${result.exitCode} timedOut ${result.timedOut} stderr ${preview(result.stderr)}`,
  };
}

function preview(value: unknown): string {
  const text =
    typeof value === "string" ? value : (JSON.stringify(value) ?? "undefined");
  return text.length > 500 ? `${text.slice(0, 500)}...` : text;
}

function printTable(rows: TableRow[]): void {
  const header = [
    "challenge",
    "language",
    "tests passed",
    "template -> failing tests",
  ];
  const widths = [
    Math.max(header[0]?.length ?? 0, ...rows.map((row) => row.challenge.length)),
    Math.max(header[1]?.length ?? 0, ...rows.map((row) => row.language.length)),
    Math.max(header[2]?.length ?? 0, ...rows.map((row) => row.passed.length)),
  ];
  const format = (challenge: string, language: string, passed: string, detail: string) =>
    [
      challenge.padEnd(widths[0] ?? 0),
      language.padEnd(widths[1] ?? 0),
      passed.padEnd(widths[2] ?? 0),
      detail,
    ].join("  ");
  console.log(format(header[0] ?? "", header[1] ?? "", header[2] ?? "", header[3] ?? ""));
  for (const row of rows) {
    console.log(format(row.challenge, row.language, row.passed, row.detail));
  }
}

main()
  .then((code) => {
    process.exit(code);
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
