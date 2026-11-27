import {
  makeEvent,
  makeInput,
  makeRun,
  makeTurn,
  TEMPLATE,
} from "./build";

/**
 * Three generation prompts that climb 3 -> 6 -> 8, then a two-prompt debug
 * that names the defect and finishes the fix.
 */
export const steadyImprover = makeInput({
  phase: "submitted",
  timeUsedSec: 480,
  turns: [
    makeTurn({
      index: 0,
      sec: 60,
      phase: "generating",
      prompt: "Write an LRU cache function in Python please.",
      promptTokens: 450,
      completionTokens: 200,
    }),
    makeTurn({
      index: 1,
      sec: 130,
      phase: "generating",
      prompt:
        "The eviction_order test fails: with capacity 2 the third put must evict the least recently used key. Also handle capacity one and refresh recency when put hits an existing key. run_lru returns the list of get results.",
    }),
    makeTurn({
      index: 2,
      sec: 215,
      phase: "generating",
      prompt:
        "Now a get must refresh recency before the next eviction, and overwriting an existing key must not evict a different key. Keep returning the list of get results from run_lru.",
    }),
    makeTurn({
      index: 3,
      sec: 330,
      phase: "debugging",
      prompt:
        "After the change the cache evicts when it is exactly full. Evict only when the size exceeds capacity in run_lru.",
      promptTokens: 950,
      completionTokens: 230,
    }),
    makeTurn({
      index: 4,
      sec: 390,
      phase: "debugging",
      prompt:
        "A cache with capacity 1 still fails: with capacity 1 the newest key must replace the old key and the old key reads -1.",
      promptTokens: 1000,
      completionTokens: 210,
    }),
  ],
  runs: [
    makeRun({
      runNumber: 1,
      sec: 90,
      phase: "generating",
      failing: [
        "eviction_order",
        "update_refreshes_recency",
        "get_refreshes_recency",
        "capacity_one",
        "overwrite_does_not_evict",
      ],
    }),
    makeRun({
      runNumber: 2,
      sec: 170,
      phase: "generating",
      failing: ["get_refreshes_recency", "overwrite_does_not_evict"],
    }),
    makeRun({ runNumber: 3, sec: 250, phase: "generating" }),
    makeRun({
      runNumber: 4,
      sec: 300,
      phase: "bug_injected",
      baseline: true,
      failing: ["overwrite_does_not_evict", "capacity_one"],
    }),
    makeRun({ runNumber: 5, sec: 360, phase: "debugging", failing: ["capacity_one"] }),
    makeRun({ runNumber: 6, sec: 420, phase: "debugging" }),
  ],
  events: [
    makeEvent("session_start", 0),
    makeEvent("tests_passed", 250),
    makeEvent("bug_injected", 300),
    makeEvent("debug_started", 330),
    makeEvent("debug_resolved", 420, { secondsSinceInjection: 120 }),
    makeEvent("paste", 140),
    makeEvent("tab_blur", 200),
    makeEvent("submit", 480),
  ],
  template: TEMPLATE,
  debugStartedSec: 330,
  debugResolvedSec: 420,
});
