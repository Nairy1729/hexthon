import type { TechniqueKey } from "./types";

/** One line per technique, for the savings popover and docs. Browser-safe. */
export const TECHNIQUE_LEGEND: Record<TechniqueKey, string> = {
  stable_prefix: "Keeps the instructions identical so the provider can cache them.",
  code_elision: "Drops code from earlier replies; your current code is sent instead.",
  rolling_summary: "Replaces turns older than the last 2 with a short summary.",
  diff_context: "Sends only the lines you changed since the last request.",
};
