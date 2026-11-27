import { and, eq } from "drizzle-orm";
import { applyTransform } from "@/lib/bugs/transform";
import { db } from "@/lib/db";
import { bugTemplates, referenceSolutions, type ExecutionResult } from "@/lib/db/schema";
import { getExecutor, ExecutorError } from "@/lib/execution";
import { enqueueRun, RunInProgressError, RunTimeoutError } from "@/lib/execution/queue";
import { runTests, type RunnerOutput, type RunnerTestCase } from "@/lib/execution/runner";
import { previewVerdict, type PreviewVerdict } from "./preview";
import { loadChallengeParts } from "./queries";
import type { AdminLanguage } from "./schemas";

/** A run as the admin sees it: every test with its name, args, and values, hidden ones included. */
export type AdminRunDto = {
  status: RunnerOutput["status"];
  passedCount: number;
  totalCount: number;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  weightedScore: number;
  durationMs: number;
  failure: { title: string; stderr: string } | null;
  results: Array<ExecutionResult & { hidden: boolean }>;
};

export type VerifyFailureReason =
  | "not_found"
  | "no_reference"
  | "no_tests"
  | "no_entry"
  | "busy"
  | "timeout"
  | "executor_unavailable";

export type VerifyFailure = { ok: false; reason: VerifyFailureReason; message: string };

export type VerifyResult =
  | {
      ok: true;
      language: AdminLanguage;
      passed: boolean;
      verifiedAt: string;
      run: AdminRunDto;
    }
  | VerifyFailure;

export type PreviewResult =
  | {
      ok: true;
      templateId: string;
      applied: boolean;
      diff: string;
      original: string;
      mutated: string;
      failedNames: string[];
      failedCount: number;
      total: number;
      verdict: PreviewVerdict;
      run: AdminRunDto | null;
    }
  | VerifyFailure;

export function toAdminRun(output: RunnerOutput): AdminRunDto {
  return {
    status: output.status,
    passedCount: output.passedCount,
    totalCount: output.totalCount,
    publicPassed: output.publicPassed,
    publicTotal: output.publicTotal,
    hiddenPassed: output.hiddenPassed,
    hiddenTotal: output.hiddenTotal,
    weightedScore: output.weightedScore,
    durationMs: output.durationMs,
    failure: output.failure ? { title: output.failure.title, stderr: output.failure.stderr } : null,
    results: output.results.map((result) => ({ ...result, hidden: result.visibility === "hidden" })),
  };
}

function failure(reason: VerifyFailureReason, message: string): VerifyFailure {
  return { ok: false, reason, message };
}

function readArgs(input: unknown): RunnerTestCase["args"] {
  if (typeof input === "object" && input !== null && !Array.isArray(input)) {
    const args = (input as { args?: unknown }).args;
    if (Array.isArray(args)) return args as RunnerTestCase["args"];
  }
  return [];
}

/** Runs `code` against every test of the challenge through the queue, one admin run per challenge at a time. */
async function runAgainstAllTests(input: {
  challengeId: string;
  language: AdminLanguage;
  code: string;
  entryName: string;
  tests: RunnerTestCase[];
}): Promise<{ ok: true; output: RunnerOutput } | VerifyFailure> {
  try {
    const output = await enqueueRun(`admin:${input.challengeId}`, () =>
      runTests({
        language: input.language,
        code: input.code,
        entryName: input.entryName,
        testCases: input.tests,
        executor: getExecutor(),
      }),
    );
    return { ok: true, output };
  } catch (error) {
    if (error instanceof RunInProgressError) {
      return failure("busy", "Another verification for this challenge is still running. Wait for it to finish.");
    }
    if (error instanceof RunTimeoutError) {
      return failure("timeout", "The run exceeded 45 seconds and was stopped.");
    }
    if (error instanceof ExecutorError) {
      return failure("executor_unavailable", `${error.message} Set EXECUTOR=local or start Piston.`);
    }
    throw error;
  }
}

function passedEverything(output: RunnerOutput): boolean {
  return output.status === "completed" && output.totalCount > 0 && output.passedCount === output.totalCount;
}

/** Runs the saved reference of one language on every test and stores the outcome. */
export async function verifyReference(challengeId: string, language: AdminLanguage): Promise<VerifyResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return failure("not_found", "This challenge no longer exists.");
  const reference = parts.references.find((item) => item.language === language);
  if (!reference) return failure("no_reference", `Save a ${language} reference solution first.`);
  if (parts.tests.length === 0) return failure("no_tests", "Add tests before verifying.");
  const entryName = parts.challenge.functionSignature[language].trim();
  if (entryName === "") return failure("no_entry", `Set the ${language} entry name on the Details tab.`);

  const ran = await runAgainstAllTests({
    challengeId,
    language,
    code: reference.code,
    entryName,
    tests: parts.tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      args: readArgs(test.inputJson),
      expected: test.expectedJson,
    })),
  });
  if (!ran.ok) return ran;

  const passed = passedEverything(ran.output);
  const verifiedAt = new Date();
  await db
    .update(referenceSolutions)
    .set({ lastVerifiedAt: verifiedAt, lastVerifiedPassed: passed })
    .where(and(eq(referenceSolutions.challengeId, challengeId), eq(referenceSolutions.language, language)));
  return { ok: true, language, passed, verifiedAt: verifiedAt.toISOString(), run: toAdminRun(ran.output) };
}

/** Applies one saved template to the saved reference, runs every test, and stores how many failed. */
export async function previewTemplate(challengeId: string, templateId: string): Promise<PreviewResult> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return failure("not_found", "This challenge no longer exists.");
  const template = parts.templates.find((item) => item.id === templateId);
  if (!template) return failure("not_found", "Save this template before previewing it.");
  const reference = parts.references.find((item) => item.language === template.language);
  if (!reference) return failure("no_reference", `Save a ${template.language} reference solution first.`);
  if (parts.tests.length === 0) return failure("no_tests", "Add tests before previewing.");
  const entryName = parts.challenge.functionSignature[template.language].trim();
  if (entryName === "") return failure("no_entry", `Set the ${template.language} entry name on the Details tab.`);

  const total = parts.tests.length;
  const transformed = applyTransform(reference.code, template.transform);
  const store = async (failed: number) => {
    await db.update(bugTemplates).set({ lastPreviewFailed: failed }).where(eq(bugTemplates.id, template.id));
  };

  if (!transformed.applied) {
    await store(0);
    return {
      ok: true,
      templateId,
      applied: false,
      diff: "",
      original: reference.code,
      mutated: reference.code,
      failedNames: [],
      failedCount: 0,
      total,
      verdict: previewVerdict({ applied: false, failed: 0, total }),
      run: null,
    };
  }

  const ran = await runAgainstAllTests({
    challengeId,
    language: template.language,
    code: transformed.code,
    entryName,
    tests: parts.tests.map((test) => ({
      id: test.id,
      name: test.name,
      visibility: test.visibility,
      weight: test.weight,
      args: readArgs(test.inputJson),
      expected: test.expectedJson,
    })),
  });
  if (!ran.ok) return ran;

  const failedNames = ran.output.results.filter((result) => !result.passed).map((result) => result.name);
  // A program that cannot run fails every test even though no result row says so.
  const failedCount = ran.output.status === "completed" ? failedNames.length : total;
  await store(failedCount);
  return {
    ok: true,
    templateId,
    applied: true,
    diff: transformed.diff,
    original: reference.code,
    mutated: transformed.code,
    failedNames,
    failedCount,
    total,
    verdict: previewVerdict({ applied: true, failed: failedCount, total }),
    run: toAdminRun(ran.output),
  };
}

/** Previews every template of a language that has no stored preview. Used when publishing. */
export async function previewMissingTemplates(
  challengeId: string,
  language: AdminLanguage,
): Promise<void> {
  const parts = await loadChallengeParts(challengeId);
  if (!parts) return;
  for (const template of parts.templates) {
    if (template.language === language && template.lastPreviewFailed === null) {
      await previewTemplate(challengeId, template.id);
    }
  }
}
