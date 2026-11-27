import { describe, expect, it } from "vitest";
import { makeEvent, makeInput, makeRun, makeTurn } from "./__fixtures__/build";
import {
  classifyTrajectory,
  incorporatesFeedback,
  scorePromptImprovement,
} from "./promptImprovement";

type Spec = { prompt: string; sec: number; phase?: "generating" | "debugging" };

function build(turns: Spec[], runs: ReturnType<typeof makeRun>[]) {
  return makeInput({
    phase: "submitted",
    timeUsedSec: 600,
    turns: turns.map((turn, index) =>
      makeTurn({ index, sec: turn.sec, phase: turn.phase ?? "generating", prompt: turn.prompt }),
    ),
    runs,
    events: [makeEvent("session_start", 0)],
  });
}

const P1 = "write run_lru for a cache in python";
const P2 = "eviction_order fails; evict the least recently used key when a third key is put";
const P3 = "get_missing_returns_minus_one fails; a get of a key that is missing must give minus one in the list";

describe("classifyTrajectory", () => {
  it("scores each shape", () => {
    expect(classifyTrajectory([2, 5, 8])).toMatchObject({ points: 5 });
    expect(classifyTrajectory([2, 5, 5, 8])).toMatchObject({ points: 4 });
    expect(classifyTrajectory([2, 5, 3, 8])).toMatchObject({ points: 3 });
    expect(classifyTrajectory([3, 3, 3])).toMatchObject({ points: 1 });
    expect(classifyTrajectory([8, 5, 2])).toMatchObject({ points: 0 });
    expect(classifyTrajectory([3, 5, 3])).toMatchObject({ points: 1 });
  });
});

describe("incorporatesFeedback", () => {
  const failing = makeRun({
    runNumber: 1,
    sec: 10,
    phase: "generating",
    failing: ["eviction_order", "capacity_one", "long_sequence_interleaved"],
  });

  it("recognizes a failing public test name, with underscores or spaces", () => {
    expect(incorporatesFeedback("eviction_order fails", failing)).toBe(true);
    expect(incorporatesFeedback("the eviction order test fails", failing)).toBe(true);
  });

  it("does not credit a passing test, a hidden name, or no run at all", () => {
    expect(incorporatesFeedback("basic_put_get fails", failing)).toBe(false);
    expect(incorporatesFeedback("capacity_one fails", failing)).toBe(false);
    expect(incorporatesFeedback("eviction_order fails", null)).toBe(false);
  });

  it("recognizes a hidden test label by position", () => {
    // Hidden tests in order: update_refreshes_recency (1), get_refreshes_recency (2), capacity_one (3).
    expect(incorporatesFeedback("Hidden test 3 fails", failing)).toBe(true);
    expect(incorporatesFeedback("Hidden test 1 fails", failing)).toBe(false);
  });

  it("recognizes an error line from the run", () => {
    const errored = makeRun({ runNumber: 1, sec: 10, phase: "generating" });
    const first = errored.results[0];
    if (!first) throw new Error("no results");
    first.passed = false;
    first.status = "error";
    first.stderr = "Traceback...\nKeyError: 'missing_key_lookup'\n";
    expect(incorporatesFeedback("I get KeyError: 'missing_key_lookup' when run", errored)).toBe(true);
    expect(incorporatesFeedback("it crashes with a key lookup problem", errored)).toBe(false);
  });
});

describe("scorePromptImprovement", () => {
  it("scores 0 when no generation prompt was sent", () => {
    const component = scorePromptImprovement(build([], [makeRun({ runNumber: 1, sec: 10, phase: "generating" })]));
    expect(component.score).toBe(0);
    expect(component.max).toBe(10);
    expect(component.criteria[0]?.evidence).toContain("0 prompts");
  });

  it("gives 10 when the first prompt reaches every test passing", () => {
    const component = scorePromptImprovement(
      build([{ prompt: P1, sec: 10 }], [makeRun({ runNumber: 1, sec: 30, phase: "generating" })]),
    );
    expect(component.score).toBe(10);
    expect(component.criteria.map((criterion) => criterion.points)).toEqual([5, 5]);
    expect(component.criteria[0]?.evidence).toBe("First prompt achieved 8/8; no refinement required.");
  });

  it("applies the one-shot rule even when later prompts follow", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: P1, sec: 10 },
          { prompt: P2, sec: 100 },
        ],
        [makeRun({ runNumber: 1, sec: 30, phase: "generating" })],
      ),
    );
    expect(component.score).toBe(10);
  });

  it("scores 0 with an explanation when the only prompt did not reach green", () => {
    const component = scorePromptImprovement(
      build(
        [{ prompt: P1, sec: 10 }],
        [makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["capacity_one", "eviction_order"] })],
      ),
    );
    expect(component.score).toBe(0);
    expect(component.criteria[0]?.evidence).toBe(
      "Only 1 generation prompt was sent and it reached 6 of 8 tests; a trajectory needs at least 2 prompts.",
    );
    expect(component.criteria[1]?.evidence).toContain("0 revisions");
  });

  it("explains a single prompt that was never run", () => {
    const component = scorePromptImprovement(build([{ prompt: P1, sec: 10 }], []));
    expect(component.criteria[0]?.evidence).toContain("never followed by a test run");
  });

  it("pairs each prompt with the best run before the next prompt", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: P1, sec: 10 },
          { prompt: P2, sec: 100 },
          { prompt: P3, sec: 200 },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["eviction_order", "capacity_one", "get_refreshes_recency"] }),
          makeRun({ runNumber: 2, sec: 60, phase: "generating", failing: ["capacity_one", "get_refreshes_recency"] }),
          makeRun({ runNumber: 3, sec: 130, phase: "generating", failing: ["get_refreshes_recency"] }),
          makeRun({ runNumber: 4, sec: 230, phase: "generating" }),
        ],
      ),
    );
    expect(component.criteria[0]?.points).toBe(5);
    expect(component.criteria[0]?.evidence).toBe(
      "Pass count by turn: 6 -> 7 -> 8 (of 8). Improved at every step.",
    );
  });

  it("scores a mixed history: 2 of 3 revisions with feedback, 1 repeat", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: P1, sec: 10 },
          { prompt: P2, sec: 60 },
          { prompt: P3, sec: 110 },
          { prompt: P3, sec: 160 },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["eviction_order"] }),
          makeRun({ runNumber: 2, sec: 80, phase: "generating", failing: ["get_missing_returns_minus_one"] }),
          makeRun({ runNumber: 3, sec: 130, phase: "generating", failing: ["capacity_one"] }),
          makeRun({ runNumber: 4, sec: 180, phase: "generating" }),
        ],
      ),
    );
    expect(component.criteria[0]?.evidence).toBe(
      "Pass count by turn: 7 -> 7 -> 7 -> 8 (of 8). Improved overall, with 2 plateaus.",
    );
    expect(component.criteria[0]?.points).toBe(4);
    expect(component.criteria[1]?.evidence).toBe(
      "2 of 3 revisions incorporated failing-test feedback; 1 revision repeated the previous prompt.",
    );
    // round(5 * (2 + 0) / 3) = 3
    expect(component.criteria[1]?.points).toBe(3);
    expect(component.score).toBe(7);
  });

  it("gives repeated prompts 0 evolution", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: P2, sec: 10 },
          { prompt: P2, sec: 60 },
          { prompt: P2, sec: 110 },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["eviction_order"] }),
          makeRun({ runNumber: 2, sec: 80, phase: "generating", failing: ["eviction_order"] }),
          makeRun({ runNumber: 3, sec: 130, phase: "generating", failing: ["eviction_order"] }),
        ],
      ),
    );
    expect(component.criteria[1]?.points).toBe(0);
    expect(component.criteria[1]?.evidence).toContain("2 revisions repeated the previous prompt");
    expect(component.criteria[0]?.points).toBe(1);
  });

  it("gives half credit to a refinement that cites no failing test", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: "write run_lru so a cache evicts the oldest key first", sec: 10 },
          { prompt: "write run_lru so a cache evicts the oldest key first and also reads refresh it", sec: 60 },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["capacity_one", "get_refreshes_recency"] }),
          makeRun({ runNumber: 2, sec: 80, phase: "generating" }),
        ],
      ),
    );
    // round(5 * 0.5 / 1) = 3 (2.5 rounds half up).
    expect(component.criteria[1]?.points).toBe(3);
    expect(component.criteria[1]?.evidence).toContain("1 revision refined the prompt without citing a failing test");
  });

  it("treats a restart that cites no feedback as 0", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: "alpha beta gamma delta epsilon zeta eta theta", sec: 10 },
          { prompt: "implement run_lru from scratch please with comments", sec: 60 },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["capacity_one"] }),
          makeRun({ runNumber: 2, sec: 80, phase: "generating" }),
        ],
      ),
    );
    expect(component.criteria[1]?.points).toBe(0);
    expect(component.criteria[1]?.evidence).toContain("1 revision restarted with a different prompt");
  });

  it("ignores debugging-phase prompts and the baseline run", () => {
    const component = scorePromptImprovement(
      build(
        [
          { prompt: P1, sec: 10 },
          { prompt: "fix the recency refresh", sec: 400, phase: "debugging" },
        ],
        [
          makeRun({ runNumber: 1, sec: 30, phase: "generating", failing: ["capacity_one"] }),
          makeRun({ runNumber: 2, sec: 300, phase: "bug_injected", baseline: true }),
          makeRun({ runNumber: 3, sec: 450, phase: "debugging" }),
        ],
      ),
    );
    // One generation prompt that did not reach green.
    expect(component.score).toBe(0);
    expect(component.criteria[0]?.evidence).toContain("reached 7 of 8 tests");
  });
});
