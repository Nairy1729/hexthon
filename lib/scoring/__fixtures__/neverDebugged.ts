import { makeEvent, makeInput, makeRun, makeTurn } from "./build";

/** A strong first prompt reaches 8/8 and the candidate submits before any defect is injected. */
export const neverDebugged = makeInput({
  phase: "submitted",
  timeUsedSec: 130,
  turns: [
    makeTurn({
      index: 0,
      sec: 50,
      phase: "generating",
      prompt:
        'Implement run_lru(capacity, ops) in Python. Each op is ["put", key, value] or ["get", key]; return the list of get results in order with -1 for a missing key. Edge cases: capacity 1, overwrite does not evict another key, get and put both refresh recency, evict the least recently used key only when size exceeds capacity. Example: capacity 2 and [["put",1,1],["get",1]] -> [1]. Tests basic_put_get and get_missing_returns_minus_one must pass.',
    }),
  ],
  runs: [makeRun({ runNumber: 1, sec: 100, phase: "generating" })],
  events: [
    makeEvent("session_start", 0),
    makeEvent("tests_passed", 100),
    makeEvent("submit", 130),
  ],
});
