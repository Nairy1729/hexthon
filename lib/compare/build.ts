import type { GraderMode, ScoreComponent, ScoreComponentKey, ScoreOverride, TokenEfficiency } from "@/lib/db/schema";
import { evaluatePrompts, type CriterionKey } from "@/lib/scoring/heuristics";
import { effectiveComponents } from "@/lib/scoring/overrides";
import type { ScoringInput } from "@/lib/scoring/types";
import type { ScorecardView } from "@/lib/scoring/view";

export const MIN_COMPARE = 2;
export const MAX_COMPARE = 3;

export type CompareComponent = {
  key: ScoreComponentKey;
  /** The score shown: an evaluator override replaces the computed one. */
  score: number;
  computed: number;
  overridden: boolean;
  /** The weight the component was scaled to. */
  max: number;
  /** The score and maximum before scaling to the challenge's rubric weights. */
  raw: number | null;
  rawMax: number | null;
  criteria: ScoreComponent["criteria"];
};

export type CompareFirstPrompt = {
  text: string;
  tokens: number;
  phase: string;
  /** The four heuristic criteria, each 0 to 5. */
  heuristic: Record<CriterionKey, number>;
};

export type CompareColumn = {
  sessionId: string;
  candidateName: string;
  challengeTitle: string;
  language: "python" | "javascript";
  total: number;
  computedTotal: number;
  graderMode: GraderMode | null;
  components: CompareComponent[];
  token: TokenEfficiency;
  /** `none` when no defect was injected. */
  defect: "fixed" | "not_fixed" | "none";
  integrity: Array<{ type: string; count: number }>;
  firstPrompt: CompareFirstPrompt | null;
};

const INTEGRITY_CHIPS = ["tab_blur", "paste", "budget_warning", "hint_accepted"] as const;

/** One candidate's column, from a completed evaluator view and the scoring input behind it. Pure. */
export function buildCompareColumn(view: ScorecardView, input: ScoringInput): CompareColumn {
  const { scorecard, header } = view;
  const overrides: ScoreOverride[] = scorecard.overrides;
  const effective = effectiveComponents(scorecard.breakdown.components, overrides);
  const rawScores = scorecard.breakdown.meta.rawScores;
  const components = scorecard.breakdown.components.map((component, index) => {
    const item = effective[index];
    return {
      key: component.key,
      score: item?.score ?? component.score,
      computed: component.score,
      overridden: Boolean(item?.override),
      max: component.max,
      raw: rawScores?.[component.key]?.score ?? null,
      rawMax: rawScores?.[component.key]?.max ?? null,
      criteria: component.criteria,
    };
  });

  const counts = scorecard.breakdown.meta.integrityCounts;
  const eventCounts = view.evaluator?.integrity.counts ?? counts;
  const first = evaluatePrompts(input).prompts[0];
  const firstTurn = input.turns[0];
  const hadDefect = input.injectedTemplate !== null;

  return {
    sessionId: view.sessionId,
    candidateName: header.candidateName,
    challengeTitle: header.challengeTitle,
    language: header.language,
    total: scorecard.totalOverridden ?? scorecard.total,
    computedTotal: scorecard.total,
    graderMode: scorecard.graderMode,
    components,
    token: scorecard.tokenEfficiency,
    defect: hadDefect ? (input.session.debugResolvedAt !== null ? "fixed" : "not_fixed") : "none",
    integrity: INTEGRITY_CHIPS.map((type) => ({ type, count: eventCounts[type] ?? 0 })),
    firstPrompt:
      first && firstTurn
        ? {
            text: firstTurn.prompt,
            tokens: first.tokens,
            phase: firstTurn.phase,
            heuristic: {
              specificity: first.specificity,
              constraints: first.constraints,
              examples: first.examples,
              conciseness: first.conciseness,
            },
          }
        : null,
  };
}

/** One y scale for every per-turn chart: the largest raw or sent value of any turn in any column. */
export function sharedYMax(columns: readonly CompareColumn[]): number {
  let max = 0;
  for (const column of columns) {
    for (const turn of column.token.perTurn ?? []) max = Math.max(max, turn.raw, turn.sent);
  }
  // Round up to a clean 500 so the axis ends on a tick.
  return Math.max(500, Math.ceil(max / 500) * 500);
}

/** Parses `?ids=a,b,c` into 2 or 3 distinct UUIDs, or explains what is wrong. */
export function parseCompareIds(raw: string | undefined): { ok: true; ids: string[] } | { ok: false; message: string } {
  const ids = [...new Set((raw ?? "").split(",").map((id) => id.trim()).filter(Boolean))];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (ids.length < MIN_COMPARE || ids.length > MAX_COMPARE) {
    return { ok: false, message: `Choose ${MIN_COMPARE} or ${MAX_COMPARE} sessions to compare; ${ids.length} selected.` };
  }
  if (ids.some((id) => !uuid.test(id))) return { ok: false, message: "One of the session ids is not valid." };
  return { ok: true, ids };
}
