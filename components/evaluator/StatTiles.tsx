import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DashboardTiles } from "@/lib/evaluator/stats";

function Tile({ label, value, hint, definition }: { label: string; value: string; hint?: string; definition: string }) {
  return (
    <div className="flex flex-col gap-1 border-r border-b border-border px-3 py-2 last:border-r-0">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs text-muted-foreground">{label}</span>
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
      {hint ? <span className="font-mono text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

const number = (value: number | null, digits = 1) =>
  value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function StatTiles({ tiles }: { tiles: DashboardTiles }) {
  return (
    <section aria-label="Summary" className="grid grid-cols-2 border-t border-l border-border md:grid-cols-3 xl:grid-cols-6">
      <Tile label="Sessions" value={number(tiles.sessions, 0)} definition="Sessions that match the filters, in any phase." />
      <Tile
        label="Scored"
        value={number(tiles.scored, 0)}
        hint={`of ${tiles.sessions}`}
        definition="Sessions with a completed scorecard. Active sessions and closed ones not yet scored are not counted."
      />
      <Tile
        label="Average total"
        value={number(tiles.averageTotal)}
        hint="of 100"
        definition="Mean total across scored sessions. An evaluator override replaces the computed total for that session."
      />
      <Tile
        label="Median tokens"
        value={number(tiles.medianTokens, 0)}
        definition="Median billable tokens used (prompt plus completion) across all matching sessions. Grading and summary calls are not billable."
      />
      <Tile
        label="Net savings"
        value={tiles.averageSavingsPct === null ? "—" : `${number(tiles.averageSavingsPct)}%`}
        definition="Mean prompt-side savings across scored sessions: tokens saved by the optimizer minus the summarizer overhead, as a share of what a naive full-history request would send."
      />
      <Tile
        label="Defect fixed"
        value={tiles.defectFixedRate === null ? "—" : `${number(tiles.defectFixedRate, 0)}%`}
        hint={`of ${tiles.defectSessions} with a defect`}
        definition="Share of sessions that received an injected defect and then passed every test in the debugging phase."
      />
    </section>
  );
}
