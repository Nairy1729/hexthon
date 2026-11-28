import type { RubricWeights } from "@/lib/db/schema";
import type { AdminLanguage } from "./schemas";

export const VERIFY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const STATEMENT_MIN_CHARS = 200;
export const MIN_PUBLIC_TESTS = 3;
export const MIN_HIDDEN_TESTS = 3;

export type EditorTab = "details" | "tests" | "reference" | "bugs" | "rubric";

export type ChecklistKey =
  | "statement"
  | "signatures"
  | "tests"
  | "reference_python"
  | "reference_javascript"
  | "bugs_python"
  | "bugs_javascript"
  | "weights";

export type ChecklistItem = {
  key: ChecklistKey;
  label: string;
  passed: boolean;
  /** Specific numbers or names, shown under the label. */
  detail: string;
  tab: EditorTab;
  /**
   * True when the item fails only because a check has not been run lately
   * (reference not verified in 24 h, template not previewed). Publishing can
   * run these checks inline.
   */
  stale?: boolean;
};

export type ChecklistInput = {
  now: Date;
  statementMd: string;
  languages: readonly AdminLanguage[];
  /** Entry function name per language; it is the signature the harness calls. */
  entry: Record<AdminLanguage, string>;
  tests: ReadonlyArray<{ visibility: "public" | "hidden" }>;
  references: ReadonlyArray<{
    language: AdminLanguage;
    lastVerifiedAt: Date | null;
    lastVerifiedPassed: boolean | null;
  }>;
  templates: ReadonlyArray<{
    language: AdminLanguage;
    key: string;
    lastPreviewFailed: number | null;
  }>;
  rubricWeights: RubricWeights;
};

export type ChecklistResult = {
  items: ChecklistItem[];
  passed: boolean;
  failing: ChecklistItem[];
};

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function rubricSum(weights: RubricWeights): number {
  return weights.promptQuality + weights.promptImprovement + weights.testCases + weights.debugTestCases;
}

function statementItem(input: ChecklistInput): ChecklistItem {
  const length = input.statementMd.trim().length;
  const hasExamples = /^##\s+Examples\b/im.test(input.statementMd);
  const problems: string[] = [];
  if (length < STATEMENT_MIN_CHARS) {
    problems.push(`${length} of ${STATEMENT_MIN_CHARS} characters`);
  }
  if (!hasExamples) problems.push('no "## Examples" heading');
  return {
    key: "statement",
    label: `Statement has ${STATEMENT_MIN_CHARS}+ characters and an Examples section`,
    passed: problems.length === 0,
    detail:
      problems.length === 0
        ? `${length} characters, "## Examples" found`
        : `Statement has ${problems.join(" and ")}`,
    tab: "details",
  };
}

function signaturesItem(input: ChecklistInput): ChecklistItem {
  const missing: string[] = [];
  for (const language of input.languages) {
    if (input.entry[language].trim() === "") missing.push(`${language} entry name`);
  }
  if (input.languages.length === 0) missing.push("a language");
  return {
    key: "signatures",
    label: "Entry function name for every language",
    passed: missing.length === 0,
    detail:
      missing.length === 0
        ? `${plural(input.languages.length, "language")} complete: ${input.languages
            .map((language) => `${language} ${input.entry[language]}`)
            .join(", ")}`
        : `Missing ${missing.join(", ")}`,
    tab: "details",
  };
}

function testsItem(input: ChecklistInput): ChecklistItem {
  const pub = input.tests.filter((test) => test.visibility === "public").length;
  const hid = input.tests.length - pub;
  const passed = pub >= MIN_PUBLIC_TESTS && hid >= MIN_HIDDEN_TESTS;
  return {
    key: "tests",
    label: `At least ${MIN_PUBLIC_TESTS} public and ${MIN_HIDDEN_TESTS} hidden tests`,
    passed,
    detail: passed
      ? `${pub} public, ${hid} hidden`
      : `${pub} public and ${hid} hidden; need ${MIN_PUBLIC_TESTS} of each`,
    tab: "tests",
  };
}

function referenceItem(input: ChecklistInput, language: AdminLanguage): ChecklistItem {
  const reference = input.references.find((item) => item.language === language);
  const base = {
    key: `reference_${language}` as const,
    label: `${language} reference passes every test (verified within 24 h)`,
    tab: "reference" as const,
  };
  if (!reference) {
    return { ...base, passed: false, detail: `No ${language} reference solution` };
  }
  if (reference.lastVerifiedAt === null) {
    return { ...base, passed: false, stale: true, detail: `${language} reference was not verified yet` };
  }
  if (reference.lastVerifiedPassed !== true) {
    return {
      ...base,
      passed: false,
      detail: `${language} reference failed at least 1 test in its last verification`,
    };
  }
  const ageMs = input.now.getTime() - reference.lastVerifiedAt.getTime();
  if (ageMs > VERIFY_MAX_AGE_MS) {
    const hours = Math.floor(ageMs / 3_600_000);
    return {
      ...base,
      passed: false,
      stale: true,
      detail: `${language} reference was last verified ${hours} h ago; the limit is 24 h`,
    };
  }
  const minutes = Math.max(0, Math.round(ageMs / 60_000));
  return {
    ...base,
    passed: true,
    detail: `Passed ${plural(input.tests.length, "test")} ${minutes} min ago`,
  };
}

function bugsItem(input: ChecklistInput, language: AdminLanguage): ChecklistItem {
  const total = input.tests.length;
  const forLanguage = input.templates.filter((template) => template.language === language);
  const usable = forLanguage.filter(
    (template) =>
      template.lastPreviewFailed !== null &&
      template.lastPreviewFailed >= 1 &&
      template.lastPreviewFailed <= total - 1,
  );
  const unpreviewed = forLanguage.filter((template) => template.lastPreviewFailed === null);
  const base = {
    key: `bugs_${language}` as const,
    label: `${language} has a bug template that breaks 1 to ${Math.max(total - 1, 1)} tests`,
    tab: "bugs" as const,
  };
  if (usable.length > 0) {
    return {
      ...base,
      passed: true,
      detail: `${usable.map((template) => `${template.key} breaks ${template.lastPreviewFailed}`).join(", ")} of ${total}`,
    };
  }
  if (forLanguage.length === 0) {
    return { ...base, passed: false, detail: `No ${language} bug templates` };
  }
  if (unpreviewed.length > 0) {
    return {
      ...base,
      passed: false,
      stale: true,
      detail: `${plural(unpreviewed.length, "template")} not previewed yet`,
    };
  }
  return {
    ...base,
    passed: false,
    detail: `${forLanguage.map((template) => `${template.key} breaks ${template.lastPreviewFailed}`).join(", ")} of ${total}; need 1 to ${total - 1}`,
  };
}

function weightsItem(input: ChecklistInput): ChecklistItem {
  const sum = rubricSum(input.rubricWeights);
  return {
    key: "weights",
    label: "Rubric weights add up to 100",
    passed: sum === 100,
    detail: `${input.rubricWeights.promptQuality} / ${input.rubricWeights.promptImprovement} / ${input.rubricWeights.testCases} / ${input.rubricWeights.debugTestCases} = ${sum}`,
    tab: "rubric",
  };
}

export type PublishGate = "publishable" | "keep_published" | "unpublish" | "blocked";

/**
 * Pure: what the publish gate does with a challenge after its checks ran.
 * A challenge is published, and stays published, only at a full checklist.
 */
export function publishGate(isPublished: boolean, checklist: ChecklistResult): PublishGate {
  if (checklist.passed) return isPublished ? "keep_published" : "publishable";
  return isPublished ? "unpublish" : "blocked";
}

/** "8/8" style count for the list badge. */
export function checklistCount(checklist: ChecklistResult): { passed: number; total: number } {
  return { passed: checklist.items.length - checklist.failing.length, total: checklist.items.length };
}

/** Pure: every check a challenge must pass before it can be published. */
export function evaluatePublishChecklist(input: ChecklistInput): ChecklistResult {
  const items: ChecklistItem[] = [statementItem(input), signaturesItem(input), testsItem(input)];
  for (const language of input.languages) items.push(referenceItem(input, language));
  for (const language of input.languages) items.push(bugsItem(input, language));
  items.push(weightsItem(input));
  const failing = items.filter((item) => !item.passed);
  return { items, passed: failing.length === 0, failing };
}
