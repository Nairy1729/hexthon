import {
  makeEvent,
  makeInput,
  makeRun,
  makeTurn,
  RECENCY_TEMPLATE,
} from "./build";

/**
 * Reaches green in two prompts, then answers a defect with "fix it" twice and
 * submits with one of two failing tests still failing.
 */
export const unresolvedDebugger = makeInput({
  phase: "submitted",
  timeUsedSec: 300,
  turns: [
    makeTurn({
      index: 0,
      sec: 40,
      phase: "generating",
      prompt: "Write run_lru in Python as an LRU cache.",
      promptTokens: 450,
      completionTokens: 200,
    }),
    makeTurn({
      index: 1,
      sec: 100,
      phase: "generating",
      prompt:
        "The eviction_order test fails; evict the least recently used key and return the list of get results from run_lru. Handle capacity one and refresh recency on get.",
    }),
    makeTurn({ index: 2, sec: 230, phase: "debugging", prompt: "fix it", promptTokens: 900, completionTokens: 200 }),
    makeTurn({ index: 3, sec: 260, phase: "debugging", prompt: "still broken, fix it", promptTokens: 1100, completionTokens: 200 }),
  ],
  runs: [
    makeRun({
      runNumber: 1,
      sec: 70,
      phase: "generating",
      failing: ["eviction_order", "capacity_one", "overwrite_does_not_evict"],
    }),
    makeRun({ runNumber: 2, sec: 150, phase: "generating" }),
    makeRun({
      runNumber: 3,
      sec: 200,
      phase: "bug_injected",
      baseline: true,
      failing: ["get_refreshes_recency", "overwrite_does_not_evict"],
    }),
    makeRun({
      runNumber: 4,
      sec: 245,
      phase: "debugging",
      failing: ["get_refreshes_recency", "overwrite_does_not_evict"],
    }),
    makeRun({ runNumber: 5, sec: 275, phase: "debugging", failing: ["overwrite_does_not_evict"] }),
  ],
  events: [
    makeEvent("session_start", 0),
    makeEvent("tests_passed", 150),
    makeEvent("bug_injected", 200),
    makeEvent("debug_started", 230),
    makeEvent("submit", 300),
    makeEvent("resubmit", 300, { debugResolved: false }),
  ],
  template: RECENCY_TEMPLATE,
  debugStartedSec: 230,
});
