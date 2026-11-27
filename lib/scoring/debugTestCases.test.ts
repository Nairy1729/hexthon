import { describe, expect, it } from "vitest";
import {
  makeEvent,
  makeInput,
  makeRun,
  makeTurn,
  RECENCY_TEMPLATE,
  TEMPLATE,
} from "./__fixtures__/build";
import { efficiencyPoints, scoreDebugTestCases } from "./debugTestCases";

const BASELINE_FAILING = ["get_refreshes_recency", "overwrite_does_not_evict"] as const;

function injected(options: {
  debugRuns?: ReturnType<typeof makeRun>[];
  debugPrompts?: string[];
  resolvedSec?: number;
  template?: typeof TEMPLATE;
}) {
  const base = [
    makeRun({ runNumber: 1, sec: 10, phase: "generating" }),
    makeRun({ runNumber: 2, sec: 100, phase: "bug_injected", baseline: true, failing: BASELINE_FAILING }),
  ];
  return makeInput({
    phase: "submitted",
    timeUsedSec: 400,
    turns: (options.debugPrompts ?? []).map((prompt, index) =>
      makeTurn({ index, sec: 120 + index * 30, phase: "debugging", prompt }),
    ),
    runs: [...base, ...(options.debugRuns ?? [])],
    events: [makeEvent("bug_injected", 100)],
    template: options.template ?? RECENCY_TEMPLATE,
    debugStartedSec: 120,
    debugResolvedSec: options.resolvedSec,
  });
}

describe("scoreDebugTestCases", () => {
  it("scores 0 and says not attempted when no defect was injected", () => {
    const input = makeInput({
      phase: "submitted",
      timeUsedSec: 60,
      turns: [],
      runs: [makeRun({ runNumber: 1, sec: 10, phase: "generating" })],
      events: [],
    });
    const result = scoreDebugTestCases(input);
    expect(result.attempted).toBe(false);
    expect(result.resolved).toBe(false);
    expect(result.component.score).toBe(0);
    expect(result.component.max).toBe(20);
    for (const criterion of result.component.criteria) {
      expect(criterion.evidence).toContain(
        "Debugging phase not attempted (submitted from the generation phase).",
      );
    }
    expect(result.component.criteria.map((criterion) => criterion.max)).toEqual([10, 6, 4]);
  });

  it("scores 0 when the defect was injected but no run followed", () => {
    const result = scoreDebugTestCases(injected({}));
    expect(result.component.score).toBe(0);
    expect(result.attempted).toBe(false);
    expect(result.component.criteria[0]?.evidence).toBe(
      "No test runs after the defect was introduced. 0 runs in the debugging phase; the baseline failed 2 of 8 tests.",
    );
  });

  it("scores 20 for a localized, fast, complete fix", () => {
    const result = scoreDebugTestCases(
      injected({
        debugPrompts: ["The recency refresh in get is missing. Fix it in run_lru."],
        debugRuns: [makeRun({ runNumber: 3, sec: 160, phase: "debugging" })],
        resolvedSec: 160,
      }),
    );
    expect(result.component.score).toBe(20);
    expect(result.attempted).toBe(true);
    expect(result.resolved).toBe(true);
    const [regression, suite, localization] = result.component.criteria;
    expect(regression?.evidence).toBe(
      "Fixed 2 of 2 tests that failed after injection: fixed get_refreshes_recency, overwrite_does_not_evict.",
    );
    expect(suite?.evidence).toBe("Final debug run (run 3) passed 8 of 8.");
    expect(localization?.evidence).toContain('matched keyword "recency"');
    expect(localization?.evidence).toContain("prompt 1");
    expect(localization?.evidence).toContain("resolved 60 s after injection");
  });

  it("gives partial regression credit and names fixed and unfixed tests", () => {
    const result = scoreDebugTestCases(
      injected({
        debugPrompts: ["fix it"],
        debugRuns: [makeRun({ runNumber: 3, sec: 160, phase: "debugging", failing: ["overwrite_does_not_evict"] })],
      }),
    );
    const [regression, suite, localization] = result.component.criteria;
    expect(regression?.points).toBe(5);
    expect(regression?.evidence).toBe(
      "Fixed 1 of 2 tests that failed after injection: fixed get_refreshes_recency; still failing overwrite_does_not_evict.",
    );
    expect(suite).toMatchObject({ points: 0 });
    expect(suite?.evidence).toBe("Final debug run (run 3) passed 7 of 8.");
    // No keyword in "fix it": localization 0, efficiency 2.
    expect(localization?.points).toBe(2);
    expect(localization?.evidence).toContain("Localization 0/2");
    expect(localization?.evidence).toContain("not resolved");
    expect(result.component.score).toBe(7);
    expect(result.resolved).toBe(false);
  });

  it("credits a manual fix with zero debug prompts", () => {
    const result = scoreDebugTestCases(
      injected({
        debugRuns: [makeRun({ runNumber: 3, sec: 200, phase: "debugging" })],
        resolvedSec: 200,
      }),
    );
    expect(result.component.score).toBe(20);
    expect(result.component.criteria[2]?.evidence).toContain("fixed manually without prompting");
  });

  it("does not credit a manual fix that did not resolve the defect", () => {
    const result = scoreDebugTestCases(
      injected({
        debugRuns: [makeRun({ runNumber: 3, sec: 200, phase: "debugging", failing: ["overwrite_does_not_evict"] })],
      }),
    );
    expect(result.component.criteria[2]?.evidence).toContain("Localization 0/2");
  });

  it("matches localization keywords at the start of a word only", () => {
    const run = [makeRun({ runNumber: 3, sec: 160, phase: "debugging" })];
    const miss = scoreDebugTestCases(
      injected({ debugPrompts: ["the overcapacity and unevicted data look wrong"], debugRuns: run, template: TEMPLATE }),
    );
    expect(miss.component.criteria[2]?.evidence).toContain("Localization 0/2");
    const hit = scoreDebugTestCases(
      injected({ debugPrompts: ["the capacity check is off by one"], debugRuns: run, template: TEMPLATE }),
    );
    expect(hit.component.criteria[2]?.evidence).toContain('matched keyword "capacity"');
  });

  it("quotes the first matching prompt, not the last", () => {
    const result = scoreDebugTestCases(
      injected({
        debugPrompts: ["fix it", "refresh the key on get", "the recency is wrong"],
        debugRuns: [makeRun({ runNumber: 3, sec: 160, phase: "debugging" })],
      }),
    );
    expect(result.component.criteria[2]?.evidence).toContain("prompt 2");
    expect(result.component.criteria[2]?.evidence).toContain('keyword "refresh"');
  });

  it("scores efficiency by debug prompt count", () => {
    expect(efficiencyPoints(0)).toBe(2);
    expect(efficiencyPoints(3)).toBe(2);
    expect(efficiencyPoints(4)).toBe(1);
    expect(efficiencyPoints(5)).toBe(1);
    expect(efficiencyPoints(6)).toBe(0);
    const prompts = Array.from({ length: 6 }, () => "the recency refresh is wrong");
    const result = scoreDebugTestCases(
      injected({ debugPrompts: prompts, debugRuns: [makeRun({ runNumber: 3, sec: 300, phase: "debugging" })] }),
    );
    // Localization 2 + efficiency 0.
    expect(result.component.criteria[2]?.points).toBe(2);
    expect(result.component.criteria[2]?.evidence).toContain("6 debug prompts");
  });

  it("never counts the baseline as a debug run, even if it is mislabelled", () => {
    const input = injected({});
    const baseline = input.runs.find((run) => run.isInjectionBaseline);
    if (!baseline) throw new Error("fixture has no baseline");
    baseline.phase = "debugging";
    const result = scoreDebugTestCases(input);
    expect(result.component.score).toBe(0);
    expect(result.component.criteria[0]?.evidence).toContain("No test runs after the defect was introduced.");
    expect(result.attempted).toBe(false);
  });

  it("uses the latest debug run as the final run", () => {
    const result = scoreDebugTestCases(
      injected({
        debugPrompts: ["recency"],
        debugRuns: [
          makeRun({ runNumber: 3, sec: 150, phase: "debugging" }),
          makeRun({ runNumber: 4, sec: 170, phase: "debugging", failing: ["overwrite_does_not_evict"] }),
        ],
        resolvedSec: 150,
      }),
    );
    expect(result.component.criteria[1]?.evidence).toBe("Final debug run (run 4) passed 7 of 8.");
    expect(result.component.criteria[0]?.points).toBe(5);
  });
});
