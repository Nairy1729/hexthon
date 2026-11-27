import { escapeRegExp } from "./text";
import type { ScorecardBreakdown, ScoringInput } from "./types";

export const HIDDEN_TEST_PLACEHOLDER = "a hidden test";
export const DEFECT_PLACEHOLDER = "the injected defect";
export const KEYWORD_PLACEHOLDER = "matched a localization keyword";

/** What a candidate-facing scorecard must not reveal. Built from the same data as the score. */
export type RedactionContext = {
  hiddenTestNames: string[];
  templateKey: string | null;
  templateTitle: string | null;
  templateDescription: string | null;
};

export function buildRedactionContext(input: {
  testCases: ScoringInput["testCases"];
  injectedTemplate: ScoringInput["injectedTemplate"];
}): RedactionContext {
  return {
    hiddenTestNames: input.testCases
      .filter((test) => test.visibility === "hidden")
      .map((test) => test.name),
    templateKey: input.injectedTemplate?.key ?? null,
    templateTitle: input.injectedTemplate?.title ?? null,
    templateDescription: input.injectedTemplate?.description ?? null,
  };
}

function replaceTerm(text: string, term: string, replacement: string): string {
  if (term.trim() === "") return text;
  const body = escapeRegExp(term.trim());
  return text.replace(new RegExp(`(?<![A-Za-z0-9_])${body}(?![A-Za-z0-9_])`, "gi"), replacement);
}

const REPEATED_HIDDEN = new RegExp(
  `${HIDDEN_TEST_PLACEHOLDER}(?:, ${HIDDEN_TEST_PLACEHOLDER})+`,
  "g",
);

/**
 * Removes what a candidate must not learn from an evidence string: hidden test
 * names, the injected template's key, title and description, and the matched
 * localization keyword. A list of hidden names becomes a count.
 */
export function redactEvidence(text: string, context: RedactionContext): string {
  let result = text;
  // Longest first, so a name that contains another is replaced whole.
  for (const name of [...context.hiddenTestNames].sort((a, b) => b.length - a.length)) {
    result = replaceTerm(result, name, HIDDEN_TEST_PLACEHOLDER);
  }
  result = result.replace(REPEATED_HIDDEN, (match) => {
    const count = match.split(HIDDEN_TEST_PLACEHOLDER).length - 1;
    return `${count} hidden tests`;
  });
  if (context.templateDescription) {
    result = replaceTerm(result, context.templateDescription, DEFECT_PLACEHOLDER);
  }
  for (const term of [context.templateTitle, context.templateKey]) {
    if (term) result = replaceTerm(result, term, DEFECT_PLACEHOLDER);
  }
  return result.replace(/matched keyword "[^"]*"/g, KEYWORD_PLACEHOLDER);
}

/** A copy of the breakdown with every evidence string redacted. */
export function redactBreakdown(
  breakdown: ScorecardBreakdown,
  context: RedactionContext,
): ScorecardBreakdown {
  return {
    ...breakdown,
    components: breakdown.components.map((component) => ({
      ...component,
      criteria: component.criteria.map((criterion) => ({
        ...criterion,
        evidence: redactEvidence(criterion.evidence, context),
      })),
    })),
  };
}
