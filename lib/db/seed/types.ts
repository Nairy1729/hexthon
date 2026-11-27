import type { BugTransform, JsonValue } from "../schema";

export type SeedLanguage = "python" | "javascript";

export type SeedTestCase = {
  name: string;
  inputJson: { args: JsonValue[] };
  expectedJson: JsonValue;
  visibility: "public" | "hidden";
  weight: number;
  orderIndex: number;
};

export type SeedReference = {
  language: SeedLanguage;
  code: string;
};

export type SeedBugTemplate = {
  key: string;
  title: string;
  description: string;
  language: SeedLanguage;
  transform: BugTransform;
  targetTestNames: string[];
  /** 2 to 4 words naming the area of the defect. Server-only: used by the mock assistant. */
  localizationKeywords: string[];
};

export type SeedChallenge = {
  title: string;
  slug: string;
  statementMd: string;
  difficulty: "easy" | "medium" | "hard";
  languages: SeedLanguage[];
  timeLimitMin: number;
  tokenBudget: number;
  functionSignature: Record<SeedLanguage, string>;
  isPublished: true;
  testCases: SeedTestCase[];
  referenceSolutions: SeedReference[];
  bugTemplates: SeedBugTemplate[];
};

const languages: SeedLanguage[] = ["python", "javascript"];

export function testCase(
  orderIndex: number,
  name: string,
  args: JsonValue[],
  expectedJson: JsonValue,
): SeedTestCase {
  const visibility = orderIndex < 3 ? "public" : "hidden";
  const weight = orderIndex < 3 ? 1 : orderIndex === 7 ? 3 : 2;
  return {
    name,
    inputJson: { args },
    expectedJson,
    visibility,
    weight,
    orderIndex,
  };
}

export function perLanguage(
  key: string,
  title: string,
  description: string,
  transformFor: (language: SeedLanguage) => BugTransform,
  targetTestNames: string[],
  localizationKeywords: string[],
): SeedBugTemplate[] {
  return languages.map((language) => ({
    key,
    title,
    description,
    language,
    transform: transformFor(language),
    targetTestNames,
    localizationKeywords,
  }));
}

export function genericComparisonFlip(): SeedBugTemplate[] {
  return perLanguage(
    "generic_comparison_flip",
    "Flip a <= comparison",
    "Replaces the first <= operator with <.",
    () => ({
      type: "regex_replace",
      pattern: "<=",
      flags: "",
      replacement: "<",
      occurrence: 1,
    }),
    [],
    ["comparison", "boundary", "<="],
  );
}
