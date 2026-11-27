import {
  makeEvent,
  makeInput,
  makeRun,
  makeTurn,
  RECENCY_TEMPLATE,
} from "./build";

/**
 * One detailed prompt reaches 8/8, a defect is injected, and one localized
 * debug prompt fixes it.
 */
export const oneShotExpert = makeInput({
  phase: "submitted",
  timeUsedSec: 240,
  turns: [
    makeTurn({
      index: 0,
      sec: 60,
      phase: "generating",
      prompt:
        'Write run_lru(capacity, ops) in Python. ops is a list of ["put", key, value] and ["get", key] operations; return a list with the result of every get, in order, and -1 for a missing key. Cover the edge cases: capacity 1 keeps only the newest key, overwriting an existing key must not evict another key, get refreshes recency before the next eviction, and eviction removes the least recently used key. Example: capacity 2, [["put",1,1],["put",2,2],["get",1],["get",2]] -> [1, 2]. It must pass basic_put_get and eviction_order.',
    }),
    makeTurn({
      index: 1,
      sec: 150,
      phase: "debugging",
      prompt:
        "A successful get no longer refreshes recency, so the wrong key is evicted. Fix the recency refresh in run_lru and return the list of get results.",
      promptTokens: 900,
      completionTokens: 220,
    }),
  ],
  runs: [
    makeRun({ runNumber: 1, sec: 95, phase: "generating" }),
    makeRun({
      runNumber: 2,
      sec: 120,
      phase: "bug_injected",
      baseline: true,
      failing: ["get_refreshes_recency", "long_sequence_interleaved"],
    }),
    makeRun({ runNumber: 3, sec: 180, phase: "debugging" }),
  ],
  events: [
    makeEvent("session_start", 0),
    makeEvent("tests_passed", 95),
    makeEvent("bug_injected", 120),
    makeEvent("debug_started", 150),
    makeEvent("debug_resolved", 180, { secondsSinceInjection: 60 }),
    makeEvent("submit", 240),
  ],
  template: RECENCY_TEMPLATE,
  debugStartedSec: 150,
  debugResolvedSec: 180,
});
