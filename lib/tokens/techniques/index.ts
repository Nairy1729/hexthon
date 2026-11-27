import type { Technique } from "../types";
import { codeElision } from "./code_elision";
import { diffContext } from "./diff_context";
import { rollingSummary } from "./rolling_summary";
import { stablePrefix } from "./stable_prefix";

/** The order techniques are applied in. */
export const TECHNIQUES: readonly Technique[] = [
  stablePrefix,
  codeElision,
  rollingSummary,
  diffContext,
];

export { TECHNIQUE_LEGEND } from "../legend";
