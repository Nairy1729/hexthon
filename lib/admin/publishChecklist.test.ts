import { describe, expect, it } from "vitest";
import { checklistCount, evaluatePublishChecklist, publishGate, type ChecklistInput } from "./publishChecklist";

const NOW = new Date("2026-11-27T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const statement = `${"Implement the function described below. ".repeat(6)}\n\n## Examples\n\nf(1) returns 2.`;

function valid(overrides: Partial<ChecklistInput> = {}): ChecklistInput {
  return {
    now: NOW,
    statementMd: statement,
    languages: ["python", "javascript"],
    entry: { python: "solve", javascript: "solve" },
    tests: [
      ...Array.from({ length: 3 }, () => ({ visibility: "public" as const })),
      ...Array.from({ length: 5 }, () => ({ visibility: "hidden" as const })),
    ],
    references: [
      { language: "python", lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: true },
      { language: "javascript", lastVerifiedAt: hoursAgo(2), lastVerifiedPassed: true },
    ],
    templates: [
      { language: "python", key: "off_by_one", lastPreviewFailed: 2 },
      { language: "javascript", key: "off_by_one", lastPreviewFailed: 3 },
    ],
    rubricWeights: { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 },
    ...overrides,
  };
}

const failingKeys = (input: ChecklistInput) => evaluatePublishChecklist(input).failing.map((item) => item.key);

describe("evaluatePublishChecklist", () => {
  it("passes a complete challenge", () => {
    const result = evaluatePublishChecklist(valid());
    expect(result.passed).toBe(true);
    expect(result.items.map((item) => item.key)).toEqual([
      "statement",
      "signatures",
      "tests",
      "reference_python",
      "reference_javascript",
      "bugs_python",
      "bugs_javascript",
      "weights",
    ]);
  });

  it("fails a short statement and names the length", () => {
    const result = evaluatePublishChecklist(valid({ statementMd: "## Examples\nshort" }));
    const item = result.failing.find((entry) => entry.key === "statement");
    expect(item?.detail).toContain("17 of 200 characters");
    expect(item?.tab).toBe("details");
  });

  it("requires an Examples heading", () => {
    const item = evaluatePublishChecklist(valid({ statementMd: "x".repeat(300) })).failing[0];
    expect(item?.key).toBe("statement");
    expect(item?.detail).toContain("## Examples");
    expect(failingKeys(valid({ statementMd: `${"x".repeat(300)}\n## Examples` }))).toEqual([]);
  });

  it("requires an entry name for each selected language only", () => {
    expect(
      failingKeys(valid({ entry: { python: "solve", javascript: "" } })),
    ).toEqual(["signatures"]);
    expect(
      failingKeys(
        valid({
          languages: ["python"],
          entry: { python: "solve", javascript: "" },
          references: [{ language: "python", lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: true }],
          templates: [{ language: "python", key: "k", lastPreviewFailed: 1 }],
        }),
      ),
    ).toEqual([]);
  });

  it("requires 3 public and 3 hidden tests", () => {
    const tests = [
      { visibility: "public" as const },
      { visibility: "public" as const },
      ...Array.from({ length: 6 }, () => ({ visibility: "hidden" as const })),
    ];
    const item = evaluatePublishChecklist(valid({ tests })).failing.find((entry) => entry.key === "tests");
    expect(item?.detail).toBe("2 public and 6 hidden; need 3 of each");
  });

  it("fails an unverified reference as stale and a failed one as not stale", () => {
    const unverified = evaluatePublishChecklist(
      valid({ references: [{ language: "python", lastVerifiedAt: null, lastVerifiedPassed: null }, { language: "javascript", lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: true }] }),
    ).failing;
    expect(unverified.map((item) => item.key)).toEqual(["reference_python"]);
    expect(unverified[0]?.stale).toBe(true);

    const broken = evaluatePublishChecklist(
      valid({ references: [{ language: "python", lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: false }, { language: "javascript", lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: true }] }),
    ).failing;
    expect(broken[0]?.key).toBe("reference_python");
    expect(broken[0]?.stale).toBeUndefined();
  });

  it("treats a verification older than 24 hours as stale, and 23 hours as fresh", () => {
    const refs = (hours: number) => [
      { language: "python" as const, lastVerifiedAt: hoursAgo(hours), lastVerifiedPassed: true },
      { language: "javascript" as const, lastVerifiedAt: hoursAgo(1), lastVerifiedPassed: true },
    ];
    expect(failingKeys(valid({ references: refs(23) }))).toEqual([]);
    const old = evaluatePublishChecklist(valid({ references: refs(25) })).failing[0];
    expect(old?.key).toBe("reference_python");
    expect(old?.stale).toBe(true);
    expect(old?.detail).toContain("25 h ago");
  });

  it("fails a language without a reference solution", () => {
    const item = evaluatePublishChecklist(valid({ references: [] })).failing[0];
    expect(item?.detail).toBe("No python reference solution");
  });

  it("needs a template that breaks between 1 and total-1 tests", () => {
    const total = 8;
    const bugs = (failed: number | null) => ({
      templates: [
        { language: "python" as const, key: "t", lastPreviewFailed: failed },
        { language: "javascript" as const, key: "t", lastPreviewFailed: 2 },
      ],
    });
    expect(failingKeys(valid(bugs(1)))).toEqual([]);
    expect(failingKeys(valid(bugs(total - 1)))).toEqual([]);
    expect(failingKeys(valid(bugs(0)))).toEqual(["bugs_python"]);
    expect(failingKeys(valid(bugs(total)))).toEqual(["bugs_python"]);
    const unpreviewed = evaluatePublishChecklist(valid(bugs(null))).failing[0];
    expect(unpreviewed?.stale).toBe(true);
    expect(unpreviewed?.detail).toBe("1 template not previewed yet");
  });

  it("accepts any one usable template among several", () => {
    const templates = [
      { language: "python" as const, key: "a", lastPreviewFailed: 0 },
      { language: "python" as const, key: "b", lastPreviewFailed: 4 },
      { language: "javascript" as const, key: "c", lastPreviewFailed: 1 },
    ];
    expect(failingKeys(valid({ templates }))).toEqual([]);
  });

  it("fails with no template for a language", () => {
    const item = evaluatePublishChecklist(
      valid({ templates: [{ language: "javascript", key: "c", lastPreviewFailed: 1 }] }),
    ).failing[0];
    expect(item).toMatchObject({ key: "bugs_python", detail: "No python bug templates", tab: "bugs" });
  });

  it("requires rubric weights that add up to 100", () => {
    const item = evaluatePublishChecklist(
      valid({ rubricWeights: { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 25 } }),
    ).failing[0];
    expect(item).toMatchObject({ key: "weights", tab: "rubric" });
    expect(item?.detail).toBe("40 / 10 / 30 / 25 = 105");
    expect(failingKeys(valid({ rubricWeights: { promptQuality: 30, promptImprovement: 20, testCases: 30, debugTestCases: 20 } }))).toEqual([]);
  });

  it("lists every failing item at once", () => {
    const result = evaluatePublishChecklist(valid({ statementMd: "", tests: [], references: [], templates: [] }));
    expect(result.passed).toBe(false);
    expect(result.failing.map((item) => item.key)).toEqual([
      "statement",
      "tests",
      "reference_python",
      "reference_javascript",
      "bugs_python",
      "bugs_javascript",
    ]);
  });
});

describe("publishGate", () => {
  it("publishes and keeps published only at a full checklist", () => {
    const full = evaluatePublishChecklist(valid());
    const short = evaluatePublishChecklist(valid({ statementMd: "## Examples\nshort" }));
    expect(checklistCount(full)).toEqual({ passed: 8, total: 8 });
    expect(publishGate(false, full)).toBe("publishable");
    expect(publishGate(true, full)).toBe("keep_published");
    expect(publishGate(false, short)).toBe("blocked");
    expect(publishGate(true, short)).toBe("unpublish");
    expect(checklistCount(short).passed).toBe(7);
  });
});
