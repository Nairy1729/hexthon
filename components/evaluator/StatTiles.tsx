import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { CountUp } from "@/components/charts/CountUp";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DashboardTiles } from "@/lib/evaluator/stats";
import { formatInt } from "@/lib/format/number";
import { cn } from "@/lib/utils";

function Tile({
  label,
  value,
  hint,
  definition,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  definition: string;
  accent?: string;
}) {
  return (
    <div className="group relative flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl border border-border/80 bg-card/75 p-4 shadow-2xs backdrop-blur-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-0 transition-opacity group-hover:opacity-100",
          accent,
        )}
      />
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={`Definition of ${label}`}
              className="text-muted-foreground/60 transition-colors hover:text-foreground"
            >
              <Info className="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{definition}</TooltipContent>
        </Tooltip>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span
          className="font-mono text-2xl font-extrabold tracking-tight text-foreground"
          data-testid={`tile-${label.toLowerCase().replace(/\s+/g, "-")}`}
        >
          {value}
        </span>
        {hint ? <span className="truncate font-mono text-xs font-medium text-muted-foreground">{hint}</span> : null}
      </div>
    </div>
  );
}

/** Six modern executive KPI tiles with smooth countup and hover lifts */
export function StatTiles({ tiles }: { tiles: DashboardTiles }) {
  return (
    <section aria-label="Summary" className="@container min-w-0">
      <div className="grid grid-cols-2 gap-3 @min-[560px]:grid-cols-3 @min-[960px]:grid-cols-6">
        <Tile
          label="Sessions"
          value={<CountUp value={tiles.sessions} />}
          definition="Sessions that match the filters, in any phase."
          accent="via-blue-500/50"
        />
        <Tile
          label="Scored"
          value={<CountUp value={tiles.scored} />}
          hint={`of ${formatInt(tiles.sessions)}`}
          definition="Sessions with a completed scorecard. Active sessions and closed ones not yet scored are not counted."
          accent="via-emerald-500/50"
        />
        <Tile
          label="Median total"
          value={<CountUp value={tiles.medianTotal} format="decimal" />}
          hint="/ 100"
          definition={`Median total across scored sessions; the average is ${
            tiles.averageTotal === null ? "–" : tiles.averageTotal.toFixed(1)
          }. An evaluator override replaces the computed total for that session.`}
          accent="via-violet-500/50"
        />
        <Tile
          label="Median tokens"
          value={<CountUp value={tiles.medianTokens} />}
          definition="Median billable tokens used (prompt plus completion) across all matching sessions. Grading and summary calls are not billable."
          accent="via-sky-500/50"
        />
        <Tile
          label="Net savings"
          value={<CountUp value={tiles.averageSavingsPct} format="pct" />}
          definition="Mean prompt-side savings across scored sessions: tokens saved by the optimizer minus the summarizer overhead, as a share of what a naive full-history request would send."
          accent="via-teal-500/50"
        />
        <Tile
          label="Defect fix rate"
          value={<CountUp value={tiles.defectFixedRate} format="pct" />}
          hint={tiles.defectFixedRate === null ? "no defects injected" : `${formatInt(tiles.defectSessions)} with defects`}
          definition="Share of candidates who fixed the defect: passing every test after the bug was injected, among sessions that reached the debugging phase."
          accent="via-amber-500/50"
        />
      </div>
    </section>
  );
}
