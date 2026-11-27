import { z } from "zod";
import type { BugTransform, JsonValue, RubricWeights } from "@/lib/db/schema";

export const LANGUAGES = ["python", "javascript"] as const;
export type AdminLanguage = (typeof LANGUAGES)[number];
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const TEST_NAME_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const ENTRY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TEMPLATE_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

export const TIME_LIMIT_RANGE = { min: 5, max: 180 } as const;
export const TOKEN_BUDGET_RANGE = { min: 1_000, max: 100_000 } as const;
export const WEIGHT_RANGE = { min: 1, max: 5 } as const;

export const DEFAULT_RUBRIC: RubricWeights = {
  promptQuality: 40,
  promptImprovement: 10,
  testCases: 30,
  debugTestCases: 20,
};

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Parses JSON text; returns undefined when it is not valid JSON. */
export function parseJsonText(text: string): { ok: true; value: JsonValue } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as JsonValue };
  } catch {
    return { ok: false };
  }
}

const entrySchema = z
  .string()
  .trim()
  .regex(ENTRY_PATTERN, "Use letters, digits, and underscores; start with a letter or underscore");

export const detailsSchema = z
  .object({
    title: z.string().trim().min(3, "Title needs at least 3 characters").max(80, "Title is limited to 80 characters"),
    slug: z
      .string()
      .trim()
      .min(3, "Slug needs at least 3 characters")
      .max(60, "Slug is limited to 60 characters")
      .regex(SLUG_PATTERN, "Use lowercase letters, digits, and single hyphens"),
    difficulty: z.enum(DIFFICULTIES),
    languages: z.array(z.enum(LANGUAGES)).min(1, "Select at least 1 language"),
    timeLimitMin: z
      .number({ error: "Enter a whole number of minutes" })
      .int("Enter a whole number of minutes")
      .min(TIME_LIMIT_RANGE.min, "Minimum is 5 minutes")
      .max(TIME_LIMIT_RANGE.max, "Maximum is 180 minutes"),
    tokenBudget: z
      .number({ error: "Enter a whole number of tokens" })
      .int("Enter a whole number of tokens")
      .min(TOKEN_BUDGET_RANGE.min, "Minimum is 1,000 tokens")
      .max(TOKEN_BUDGET_RANGE.max, "Maximum is 100,000 tokens"),
    entry: z.object({ python: z.string().trim(), javascript: z.string().trim() }),
    statementMd: z.string().min(1, "Write the problem statement"),
  })
  .superRefine((value, ctx) => {
    for (const language of value.languages) {
      const entry = entrySchema.safeParse(value.entry[language]);
      if (!entry.success) {
        ctx.addIssue({
          code: "custom",
          path: ["entry", language],
          message: value.entry[language] === "" ? `Enter the ${language} entry name` : (entry.error.issues[0]?.message ?? "Invalid entry name"),
        });
      }
    }
  });

export type DetailsInput = z.infer<typeof detailsSchema>;

const jsonText = (label: string) =>
  z.string().superRefine((text, ctx) => {
    if (!parseJsonText(text).ok) ctx.addIssue({ code: "custom", message: `${label} is not valid JSON` });
  });

export const testRowSchema = z.object({
  /** The stored test id. Not `id`: react-hook-form reserves that key in field arrays. */
  rowId: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Name the test")
    .max(60, "Name is limited to 60 characters")
    .regex(TEST_NAME_PATTERN, "Use snake_case, like empty_input"),
  visibility: z.enum(["public", "hidden"]),
  weight: z
    .number({ error: "Weight is 1 to 5" })
    .int("Weight is 1 to 5")
    .min(WEIGHT_RANGE.min, "Weight is 1 to 5")
    .max(WEIGHT_RANGE.max, "Weight is 1 to 5"),
  args: jsonText("Args").superRefine((text, ctx) => {
    const parsed = parseJsonText(text);
    if (parsed.ok && !Array.isArray(parsed.value)) {
      ctx.addIssue({ code: "custom", message: "Args must be a JSON array, one item per argument" });
    }
  }),
  expected: jsonText("Expected"),
});

export type TestRowInput = z.infer<typeof testRowSchema>;

export const testsSchema = z
  .object({ tests: z.array(testRowSchema) })
  .superRefine((value, ctx) => {
    const seen = new Map<string, number>();
    value.tests.forEach((row, index) => {
      const first = seen.get(row.name);
      if (first !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["tests", index, "name"],
          message: `Duplicate name; test ${first + 1} already uses it`,
        });
      } else {
        seen.set(row.name, index);
      }
    });
    const pub = value.tests.filter((row) => row.visibility === "public").length;
    const hid = value.tests.length - pub;
    if (pub < 1) {
      ctx.addIssue({ code: "custom", path: ["tests"], message: `Add at least 1 public test (has ${pub})` });
    }
    if (hid < 1) {
      ctx.addIssue({ code: "custom", path: ["tests"], message: `Add at least 1 hidden test (has ${hid})` });
    }
  });

export type TestsInput = z.infer<typeof testsSchema>;

/** The shape of the seed files, accepted by the Import JSON dialog. */
export const importedTestSchema = z.object({
  name: z.string(),
  inputJson: z.object({ args: z.array(z.unknown()) }),
  expectedJson: z.unknown(),
  visibility: z.enum(["public", "hidden"]),
  weight: z.number().int().min(1).max(5).optional(),
});
export const importedTestsSchema = z.array(importedTestSchema).min(1, "The array has 0 tests");

export const referenceSchema = z.object({
  language: z.enum(LANGUAGES),
  code: z.string().trim().min(1, "Paste the reference solution"),
});
export type ReferenceInput = z.infer<typeof referenceSchema>;

function regexCompiles(pattern: string, flags: string): string | null {
  try {
    new RegExp(pattern, flags);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid regular expression";
  }
}

const occurrenceField = z
  .number({ error: "Occurrence is a whole number from 1" })
  .int("Occurrence is a whole number from 1")
  .min(1, "Occurrence is a whole number from 1");

const patternField = z.string().min(1, "Enter a pattern");

export const transformSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("regex_replace"),
      pattern: patternField,
      flags: z.string().regex(/^[dgimsuvy]*$/, "Flags use the letters dgimsuvy"),
      replacement: z.string(),
      occurrence: occurrenceField,
    }),
    z.object({
      type: z.literal("line_delete"),
      pattern: patternField,
      occurrence: occurrenceField,
    }),
    z.object({
      type: z.literal("constant_shift"),
      pattern: patternField,
      delta: z
        .number({ error: "Delta is a non-zero whole number" })
        .int("Delta is a non-zero whole number")
        .refine((value) => value !== 0, "Delta is a non-zero whole number"),
      occurrence: occurrenceField,
    }),
  ])
  .superRefine((value, ctx) => {
    const flags = value.type === "regex_replace" ? value.flags : "";
    const problem = regexCompiles(value.pattern, flags);
    if (problem) ctx.addIssue({ code: "custom", path: ["pattern"], message: problem });
    if (value.type === "constant_shift" && !/\((?!\?)/.test(value.pattern)) {
      ctx.addIssue({
        code: "custom",
        path: ["pattern"],
        message: "Capture the number to shift in group 1, like (\\d+)",
      });
    }
  });

export const bugTemplateSchema = z.object({
  /** The stored template id. Not `id`: react-hook-form reserves that key in field arrays. */
  rowId: z.string().uuid().optional(),
  language: z.enum(LANGUAGES),
  key: z
    .string()
    .trim()
    .min(2, "Key needs at least 2 characters")
    .max(60, "Key is limited to 60 characters")
    .regex(TEMPLATE_KEY_PATTERN, "Use lowercase letters, digits, and underscores"),
  title: z.string().trim().min(3, "Title needs at least 3 characters").max(80, "Title is limited to 80 characters"),
  description: z.string().trim().min(3, "Describe what the defect does").max(300, "Description is limited to 300 characters"),
  transform: transformSchema,
  targetTestNames: z.array(z.string()),
  localizationKeywords: z
    .array(z.string().trim().min(1))
    .min(2, "Add 2 to 4 keywords")
    .max(4, "Add 2 to 4 keywords"),
});

export type BugTemplateInput = z.infer<typeof bugTemplateSchema>;

export const bugTemplatesSchema = z
  .object({ templates: z.array(bugTemplateSchema) })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.templates.forEach((template, index) => {
      const id = `${template.language}:${template.key}`;
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["templates", index, "key"],
          message: `Another ${template.language} template already uses this key`,
        });
      }
      seen.add(id);
    });
  });

export const rubricSchema = z
  .object({
    promptQuality: z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Minimum is 0").max(100, "Maximum is 100"),
    promptImprovement: z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Minimum is 0").max(100, "Maximum is 100"),
    testCases: z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Minimum is 0").max(100, "Maximum is 100"),
    debugTestCases: z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Minimum is 0").max(100, "Maximum is 100"),
  })
  .superRefine((value, ctx) => {
    const sum = value.promptQuality + value.promptImprovement + value.testCases + value.debugTestCases;
    if (sum !== 100) {
      ctx.addIssue({ code: "custom", path: [], message: `Weights add up to ${sum}; they must add up to 100` });
    }
  });

export function transformToJson(transform: z.infer<typeof transformSchema>): BugTransform {
  return transform;
}

export const idSchema = z.string().uuid();

export type FieldErrors = Record<string, string>;

/** Flattens Zod issues to `path.like.this` keys; the first message per path wins. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
