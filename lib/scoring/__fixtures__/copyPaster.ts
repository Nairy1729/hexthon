import { makeEvent, makeInput, makeRun, makeTurn, STATEMENT } from "./build";

/**
 * Pastes the whole statement, then sends it again twice. Tests stay at 4/8
 * until the clock runs out.
 */
export const copyPaster = makeInput({
  phase: "expired",
  timeUsedSec: 1800,
  turns: [
    makeTurn({ index: 0, sec: 60, phase: "generating", prompt: STATEMENT, promptTokens: 700, completionTokens: 300 }),
    makeTurn({ index: 1, sec: 400, phase: "generating", prompt: STATEMENT, promptTokens: 1700, completionTokens: 300 }),
    makeTurn({ index: 2, sec: 900, phase: "generating", prompt: STATEMENT, promptTokens: 2700, completionTokens: 300 }),
  ],
  runs: [
    makeRun({
      runNumber: 1,
      sec: 100,
      phase: "generating",
      failing: ["update_refreshes_recency", "get_refreshes_recency", "capacity_one", "overwrite_does_not_evict"],
    }),
    makeRun({
      runNumber: 2,
      sec: 450,
      phase: "generating",
      failing: ["update_refreshes_recency", "get_refreshes_recency", "capacity_one", "overwrite_does_not_evict"],
    }),
    makeRun({
      runNumber: 3,
      sec: 950,
      phase: "generating",
      failing: ["update_refreshes_recency", "get_refreshes_recency", "capacity_one", "overwrite_does_not_evict"],
    }),
  ],
  events: [
    makeEvent("session_start", 0),
    makeEvent("paste", 55),
    makeEvent("paste", 395),
    makeEvent("paste", 895),
    makeEvent("tab_blur", 600),
    makeEvent("tab_focus", 640),
    makeEvent("time_expired", 1800),
  ],
});
