import { createHash } from "node:crypto";
import type { BugTransform } from "@/lib/db/schema";
import { runTests, type RunnerOutput, type RunnerTestCase } from "@/lib/execution/runner";
import type { Executor } from "@/lib/execution/types";
import { mulberry32, shuffle } from "./prng";
import { applyTransform } from "./transform";

type Language = "python" | "javascript";

export const GENERIC_TEMPLATE_KEY = "generic_comparison_flip";
export const LAST_RESORT_KEY = "return_shadow";
/** Applicable templates scanned while looking for a preferred one. */
export const MAX_APPLICABLE_SCANNED = 3;

export type InjectorTemplate = {
  id: string;
  key: string;
  language: Language;
  transform: BugTransform;
  localizationKeywords: string[];
};

export type InjectionAttempt = {
  key: string;
  applied: boolean;
  /** Tests that fail on the mutated code; null when the template did not apply. */
  failed: number | null;
};

export type InjectionResult = {
  /** `id` is null for the built-in last resort, which is not a stored BugTemplate. */
  template: { id: string | null; key: string; localizationKeywords: string[] };
  mutatedCode: string;
  diff: string;
  baselineRun: RunnerOutput;
  attempts: InjectionAttempt[];
  lastResort: boolean;
};

export type SelectAndApplyInput = {
  session: { id: string; seed: number; language: Language; currentCode: string };
  challenge: { entryName: string };
  templates: InjectorTemplate[];
  /** ALL tests, hidden included. */
  testCases: RunnerTestCase[];
  executor: Executor;
  perTestTimeoutMs?: number;
};

export class InjectionImpossibleError extends Error {
  constructor() {
    super("No defect could be injected into this code");
    this.name = "InjectionImpossibleError";
  }
}

/**
 * Candidate order for a session: non-generic templates for the language in a
 * seeded shuffle, then the generic template. Sorting by key first makes the
 * order independent of how the rows were read from the database.
 */
export function orderCandidates(
  templates: InjectorTemplate[],
  language: Language,
  seed: number,
): InjectorTemplate[] {
  const forLanguage = templates
    .filter((template) => template.language === language)
    .sort((a, b) => a.key.localeCompare(b.key));
  const specific = forLanguage.filter((template) => template.key !== GENERIC_TEMPLATE_KEY);
  const generic = forLanguage.filter((template) => template.key === GENERIC_TEMPLATE_KEY);
  return [...shuffle(specific, mulberry32(seed)), ...generic];
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * The code a defect is injected into: the candidate's latest green code. The
 * editor's code is used while it is still what the last all-pass run executed.
 * After manual edits since that run, the run's own code is used instead, so a
 * half-finished edit cannot make the injection break everything.
 */
export function pickCleanCode(input: {
  currentCode: string;
  lastGreen: { code: string; codeHash: string } | null;
}): string {
  const { currentCode, lastGreen } = input;
  if (!lastGreen) return currentCode;
  return sha256(currentCode) === lastGreen.codeHash ? currentCode : lastGreen.code;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function entryStart(language: Language, code: string, entry: string): number {
  const name = escapeRegExp(entry);
  const pattern =
    language === "python"
      ? new RegExp(`(^|\\n)[ \\t]*(async\\s+)?def\\s+${name}\\s*\\(`)
      : new RegExp(
          `function\\s*\\*?\\s*${name}\\s*\\(|(const|let|var)\\s+${name}\\s*=|(^|\\n)\\s*${name}\\s*=`,
        );
  return pattern.exec(code)?.index ?? 0;
}

/**
 * Built-in last resort: the first `return ` inside the entry function becomes a
 * constant return, and the original expression stays behind as comment text.
 */
export function returnShadowTransform(
  language: Language,
  code: string,
  entry: string,
): BugTransform {
  const start = entryStart(language, code, entry);
  const before = code.slice(0, start).match(/return /g)?.length ?? 0;
  return {
    type: "regex_replace",
    pattern: "return ",
    flags: "",
    replacement: language === "python" ? "return None  # " : "return null; // ",
    occurrence: before + 1,
  };
}

function failedCount(output: RunnerOutput): number {
  return output.totalCount - output.passedCount;
}

/**
 * Picks and applies a bug template to the candidate's own passing code.
 *
 * Acceptance: the mutated code must fail at least one test and pass at least
 * one. The first template failing between 2 tests and half of them wins; if
 * none of the first three applicable templates does, the first acceptable one
 * is used. With nothing acceptable among all applicable templates, the
 * return-shadow last resort breaks the entry function outright.
 */
export async function selectAndApply(input: SelectAndApplyInput): Promise<InjectionResult> {
  const { session, challenge, templates, testCases, executor } = input;
  const total = testCases.length;
  const attempts: InjectionAttempt[] = [];
  const candidates = orderCandidates(templates, session.language, session.seed);

  const execute = (code: string) =>
    runTests({
      language: session.language,
      code,
      entryName: challenge.entryName,
      testCases,
      executor,
      perTestTimeoutMs: input.perTestTimeoutMs,
    });

  let fallback: InjectionResult | null = null;
  let applicable = 0;

  for (const template of candidates) {
    // Keep scanning past three only while nothing acceptable has been found.
    if (fallback && applicable >= MAX_APPLICABLE_SCANNED) break;
    const mutation = applyTransform(session.currentCode, template.transform);
    if (!mutation.applied) {
      attempts.push({ key: template.key, applied: false, failed: null });
      continue;
    }
    applicable += 1;
    const baselineRun = await execute(mutation.code);
    const failed = failedCount(baselineRun);
    attempts.push({ key: template.key, applied: true, failed });
    if (failed < 1 || failed > total - 1) continue;

    const result: InjectionResult = {
      template: {
        id: template.id,
        key: template.key,
        localizationKeywords: template.localizationKeywords,
      },
      mutatedCode: mutation.code,
      diff: mutation.diff,
      baselineRun,
      attempts,
      lastResort: false,
    };
    if (failed >= 2 && failed <= total / 2) return result;
    fallback ??= result;
  }
  if (fallback) return fallback;

  const transform = returnShadowTransform(
    session.language,
    session.currentCode,
    challenge.entryName,
  );
  const mutation = applyTransform(session.currentCode, transform);
  if (!mutation.applied) {
    attempts.push({ key: LAST_RESORT_KEY, applied: false, failed: null });
    throw new InjectionImpossibleError();
  }
  const baselineRun = await execute(mutation.code);
  attempts.push({ key: LAST_RESORT_KEY, applied: true, failed: failedCount(baselineRun) });
  return {
    template: {
      id: null,
      key: LAST_RESORT_KEY,
      localizationKeywords: ["return", "value"],
    },
    mutatedCode: mutation.code,
    diff: mutation.diff,
    baselineRun,
    attempts,
    lastResort: true,
  };
}
