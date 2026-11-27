import { loadScoringInput } from "@/lib/scoring/load";
import { getScorecardView } from "@/lib/scoring/service";
import { buildCompareColumn, type CompareColumn } from "./build";

export type CompareLoad = {
  columns: CompareColumn[];
  /** Sessions that exist but have no completed scorecard yet. */
  unscored: Array<{ sessionId: string; reason: string }>;
  /** Ids that match no session. */
  missing: string[];
};

/** Loads each session's evaluator scorecard and scoring input. Evaluator and admin pages only. */
export async function loadCompare(ids: string[]): Promise<CompareLoad> {
  const result: CompareLoad = { columns: [], unscored: [], missing: [] };
  const loaded = await Promise.all(
    ids.map(async (id) => {
      const [view, input] = await Promise.all([getScorecardView(id, "evaluator"), loadScoringInput(id)]);
      return { id, view, input };
    }),
  );
  for (const { id, view, input } of loaded) {
    if (!input) result.missing.push(id);
    else if (!view) result.unscored.push({ sessionId: id, reason: `${input.session.candidateName} has no completed scorecard yet.` });
    else result.columns.push(buildCompareColumn(view, input));
  }
  return result;
}
