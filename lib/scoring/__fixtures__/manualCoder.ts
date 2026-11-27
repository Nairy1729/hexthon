import {
  makeEvent,
  makeInput,
  makeRun,
  TEMPLATE,
} from "./build";

/** Writes and fixes everything by hand: no prompts at all. */
export const manualCoder = makeInput({
  phase: "submitted",
  timeUsedSec: 520,
  turns: [],
  runs: [
    makeRun({ runNumber: 1, sec: 200, phase: "generating", failing: ["capacity_one", "long_sequence_interleaved"] }),
    makeRun({ runNumber: 2, sec: 400, phase: "generating" }),
    makeRun({
      runNumber: 3,
      sec: 420,
      phase: "bug_injected",
      baseline: true,
      failing: ["capacity_one", "overwrite_does_not_evict"],
    }),
    makeRun({ runNumber: 4, sec: 500, phase: "debugging" }),
  ],
  events: [
    makeEvent("session_start", 0),
    makeEvent("tests_passed", 400),
    makeEvent("bug_injected", 420),
    makeEvent("debug_started", 500),
    makeEvent("debug_resolved", 500, { secondsSinceInjection: 80 }),
    makeEvent("submit", 520),
  ],
  template: TEMPLATE,
  debugStartedSec: 500,
  debugResolvedSec: 500,
});
