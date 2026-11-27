import { describe, expect, it } from "vitest";
import { oneShotExpert, steadyImprover, unresolvedDebugger } from "./__fixtures__";
import { HIDDEN_NAMES, TEMPLATE } from "./__fixtures__/build";
import { heuristicGrader } from "./grader";
import { computeScorecard } from "./index";
import { buildRedactionContext, redactBreakdown, redactEvidence } from "./redact";

const context = buildRedactionContext({
  testCases: oneShotExpert.testCases,
  injectedTemplate: TEMPLATE,
});

describe("redactEvidence", () => {
  it("replaces a hidden test name", () => {
    expect(
      redactEvidence(
        "Passed 4 of 5 hidden tests (weight 9 of 11) on run 2: failed long_sequence_interleaved.",
        context,
      ),
    ).toBe("Passed 4 of 5 hidden tests (weight 9 of 11) on run 2: failed a hidden test.");
  });

  it("turns a list of hidden names into a count", () => {
    expect(redactEvidence("failed capacity_one, overwrite_does_not_evict, get_refreshes_recency.", context)).toBe(
      "failed 3 hidden tests.",
    );
  });

  it("keeps public test names", () => {
    expect(redactEvidence("Passed 2 of 3 public tests on run 2: failed eviction_order.", context)).toBe(
      "Passed 2 of 3 public tests on run 2: failed eviction_order.",
    );
  });

  it("does not touch a longer identifier that merely contains a hidden name", () => {
    expect(redactEvidence("capacity_one_extra stays", context)).toBe("capacity_one_extra stays");
  });

  it("replaces the template key, title, and description", () => {
    expect(redactEvidence("Injected eviction_boundary.", context)).toBe("Injected the injected defect.");
    expect(redactEvidence("The Evict at capacity template.", context)).toBe(
      "The the injected defect template.",
    );
    expect(redactEvidence(`${TEMPLATE.description} (see above)`, context)).toBe("the injected defect (see above)");
  });

  it("removes the matched localization keyword", () => {
    expect(
      redactEvidence('Localization 2/2: prompt 3 localized the defect (matched keyword "capacity").', context),
    ).toBe("Localization 2/2: prompt 3 localized the defect (matched a localization keyword).");
  });

  it("is a no-op for text with nothing hidden", () => {
    const plain = "Average 3.5/5 across 4 prompts.";
    expect(redactEvidence(plain, context)).toBe(plain);
  });
});

describe("redactBreakdown", () => {
  it("leaves no hidden name, template key, or keyword in any evidence of a scored fixture", () => {
    for (const input of [oneShotExpert, steadyImprover, unresolvedDebugger]) {
      const card = computeScorecard(input, heuristicGrader(input));
      const redacted = redactBreakdown(card, buildRedactionContext(input));
      const text = JSON.stringify(redacted);
      for (const name of HIDDEN_NAMES) expect(text).not.toContain(name);
      expect(text).not.toContain("eviction_boundary");
      expect(text).not.toContain("get_skips_recency");
      expect(text).not.toContain("matched keyword");
      // The numbers survive.
      expect(redacted.total).toBe(card.total);
      expect(redacted.components.map((component) => component.score)).toEqual(
        card.components.map((component) => component.score),
      );
    }
  });

  it("does not mutate the input", () => {
    const card = computeScorecard(unresolvedDebugger, heuristicGrader(unresolvedDebugger));
    const before = JSON.stringify(card);
    redactBreakdown(card, buildRedactionContext(unresolvedDebugger));
    expect(JSON.stringify(card)).toBe(before);
  });
});
