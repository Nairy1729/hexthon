import { Badge } from "@/components/ui/badge";
import { formatUsd, TOKEN_BADGE_LABEL } from "@/lib/scoring/display";
import { formatInt } from "@/lib/session/display";
import type { TokenEfficiency } from "@/lib/scoring/types";
import { techniqueChips } from "@/lib/tokens/meter";
import { LazyTokenChart } from "./LazyTokenChart";

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 bg-background px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

/**
 * Token analytics for both audiences. Not part of the 100 points. Grading
 * calls are excluded. Scorecards computed before the token optimizer lack the
 * per-turn data; they show the totals and an explicit note instead.
 */
export function TokenEfficiencyCard({ tokens }: { tokens: TokenEfficiency }) {
  const perTurn = tokens.perTurn ?? [];
  const chips = techniqueChips(tokens.techniqueCounts);
  return (
    <section aria-labelledby="token-efficiency" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="token-efficiency" className="text-sm font-medium">
          Token efficiency
        </h2>
        <Badge variant="outline">{TOKEN_BADGE_LABEL[tokens.badge]}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-3">
        <Cell label="Used" value={`${formatInt(tokens.used)} of ${formatInt(tokens.budget)}`} />
        <Cell label="Saved, net (prompt side)" value={formatInt(tokens.saved)} />
        <Cell label="Savings" value={`${tokens.savingsPct.toFixed(1)}%`} />
        <Cell label="Optimizer overhead" value={`${formatInt(tokens.overhead ?? 0)} tok`} />
        <Cell label="Cached prompt tokens" value={formatInt(tokens.cached ?? 0)} />
        <Cell label="Cost (estimated)" value={formatUsd(tokens.costUsd)} />
        <Cell label="Prompts" value={formatInt(tokens.turns)} />
        <Cell label="Average per prompt" value={`${formatInt(tokens.avgTokensPerTurn)} tok`} />
        <Cell
          label="Hints shown / accepted"
          value={
            tokens.hints ? `${tokens.hints.shown} / ${tokens.hints.accepted}` : "not recorded"
          }
        />
      </dl>

      {perTurn.length > 0 ? (
        <div className="border border-border px-3 py-2">
          <LazyTokenChart perTurn={perTurn} />
        </div>
      ) : (
        <p className="border border-border px-3 py-3 text-sm text-muted-foreground">
          {tokens.turns === 0
            ? "No prompts were sent, so there is nothing to chart."
            : "Per-turn counts were not recorded for this scorecard. It was computed before the token optimizer."}
        </p>
      )}

      {chips.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Techniques applied">
          {chips.map((chip) => (
            <li key={chip}>
              <Badge variant="outline" className="font-mono">
                {chip}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Shown for context; token efficiency is not part of the 100 points. Savings are prompt-side
        and net of the summarizer&apos;s overhead; cost uses list prices and is an estimate.
      </p>
    </section>
  );
}
