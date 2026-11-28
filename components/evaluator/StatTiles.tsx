import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { CountUp } from "@/components/charts/CountUp";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DashboardTiles } from "@/lib/evaluator/stats";
import { formatInt } from "@/lib/format/number";

function Tile({ label, value, hint, definition }: { label: string; value: ReactNode; hint?: string; definition: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 border-r border-b border-border px-3 py-2">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs text-muted-foreground">{label}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" aria-label={`Definition of ${label}`} className="text-muted-foreground hover:text-foreground">
              <Info className="size-3" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{definition}</TooltipContent>
        </Tooltip>
      </div>
      <span className="font-mono text-base font-semibold" data-testid={`tile-${label.toLowerCase().replace(/\s+/g, "-")}`}>
        {value}
      </span>
      {hint ? <span className="truncate font-mono text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

/** Six tiles: 6 per row from a 960px container, 3 from 560px, 2 below. Values count up once on first load. */
export function StatTiles({ tiles }: { tiles: DashboardTiles }) {
  return (
    <section aria-label="Summary" className="@container min-w-0">
      <div className="grid grid-cols-2 border-t border-l border-border @min-[560px]:grid-cols-3 @min-[960px]:grid-cols-6">
        <Tile label="Sessions" value={<CountUp value={tiles.sessions} />} definition="Sessions that match the filters, in any phase." />
        <Tile
          label="Scored"
          value={<CountUp value={tiles.scored} />}
          hint={`of ${formatInt(tiles.sessions)}`}
          definition="Sessions with a completed scorecard. Active sessions and closed ones not yet scored are not counted."
        />
        <Tile
          label="Median total"
          value={<CountUp value={tiles.medianTotal} format="decimal" />}
          hint="of 100"
          definition={`Median total across scored sessions; the average is ${
            tiles.averageTotal === null ? "–" : tiles.averageTotal.toFixed(1)
          }. An evaluator override replaces the computed total for that session.`}
        />
        <Tile
          label="Median tokens"
          value={<CountUp value={tiles.medianTokens} />}
          definition="Median billable tokens used (prompt plus completion) across all matching sessions. Grading and summary calls are not billable."
        />
        <Tile
          label="Net savings"
          value={<CountUp value={tiles.averageSavingsPct} format="pct" />}
          definition="Mean prompt-side savings across scored sessions: tokens saved by the optimizer minus the summarizer overhead, as a share of what a naive full-history request would send."
        />
        <Tile
          label="Defect fixed"
          value={<CountUp value={tiles.defectFixedRate} format="pct" digits={0} />}
          hint={`of ${formatInt(tiles.defectSessions)} with a defect`}
          definition="Share of sessions that received an injected defect and then passed every test in the debugging phase."
        />
      </div>
    </section>
  );
}
