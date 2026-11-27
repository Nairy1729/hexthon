import { logStatusAggregation } from "./log-status-aggregation";
import { lruCache } from "./lru-cache";
import { mergeIntervals } from "./merge-intervals";
import type { SeedChallenge } from "./types";

export const seedChallenges: SeedChallenge[] = [
  logStatusAggregation,
  lruCache,
  mergeIntervals,
];

const headings = [
  "## Overview",
  "## Function signature",
  "## Input",
  "## Output",
  "## Rules",
  "## Examples",
  "## Edge cases",
];

export function assertSeedInvariants(challenges: SeedChallenge[]): void {
  const slugs = new Set<string>();
  for (const challenge of challenges) {
    if (slugs.has(challenge.slug)) {
      throw new Error(`Duplicate challenge slug ${challenge.slug}`);
    }
    slugs.add(challenge.slug);
    if (challenge.testCases.length !== 8) {
      throw new Error(`${challenge.slug} must have 8 test cases`);
    }
    for (const heading of headings) {
      if (!challenge.statementMd.includes(heading)) {
        throw new Error(`${challenge.slug} statement is missing ${heading}`);
      }
    }
    const names = new Set<string>();
    for (const testCase of challenge.testCases) {
      if (!/^[a-z0-9_]+$/.test(testCase.name)) {
        throw new Error(`${challenge.slug} test name ${testCase.name} is not snake_case`);
      }
      if (names.has(testCase.name)) {
        throw new Error(`${challenge.slug} duplicates test ${testCase.name}`);
      }
      names.add(testCase.name);
      const visibility = testCase.orderIndex < 3 ? "public" : "hidden";
      const weight = testCase.orderIndex < 3 ? 1 : testCase.orderIndex === 7 ? 3 : 2;
      if (testCase.visibility !== visibility || testCase.weight !== weight) {
        throw new Error(`${challenge.slug} ${testCase.name} has the wrong visibility or weight`);
      }
    }
    for (const language of ["python", "javascript"] as const) {
      const solution = challenge.referenceSolutions.find(
        (item) => item.language === language,
      );
      if (!solution) {
        throw new Error(`${challenge.slug} is missing a ${language} reference`);
      }
      const templates = challenge.bugTemplates.filter(
        (item) => item.language === language,
      );
      if (!templates.some((item) => item.key === "generic_comparison_flip")) {
        throw new Error(`${challenge.slug} ${language} is missing generic_comparison_flip`);
      }
      for (const template of templates) {
        for (const name of template.targetTestNames) {
          if (!names.has(name)) {
            throw new Error(
              `${challenge.slug} ${language} ${template.key} targets unknown test ${name}`,
            );
          }
        }
      }
    }
  }
}

assertSeedInvariants(seedChallenges);

export type { SeedChallenge } from "./types";
