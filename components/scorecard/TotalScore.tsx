import type { GraderMode } from "@/lib/scoring/types";
import { ScoreRing, type RingSize } from "@/components/charts/ScoreRing";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONE_STROKE, toneForPercent } from "@/lib/scoring/display";

/** A ring (96 px, 64 px in a comparison, or 48 px): pass from 75, warn from 50, fail below. Fills once in 600 ms. */
export function TotalScore({
  total,
  totalOverridden = null,
  graderMode,
  size = 96,
}: {
  total: number;
  /** The total with evaluator overrides applied; shown instead of `total` when set. */
  totalOverridden?: number | null;
  graderMode: GraderMode | null;
  size?: RingSize;
}) {
  const shown = totalOverridden ?? total;
  const tone = toneForPercent(Math.max(0, Math.min(100, shown)));
  return (
    <div className="flex flex-col items-center gap-2">
      <ScoreRing value={shown} size={size} toneClassName={TONE_STROKE[tone]} label={`Total score ${shown} out of 100`}>
        <span className={`font-mono font-semibold ${size === 96 ? "text-base" : "text-sm"}`} data-testid="total-score">
          {shown}
        </span>
        {size === 96 ? <span className="font-mono text-xs text-muted-foreground">/ 100</span> : null}
      </ScoreRing>
      {totalOverridden !== null ? (
        <div className="flex flex-col items-center gap-1">
          <Badge variant="outline" className="border-info/40 text-info">
            Overridden
          </Badge>
          <span className="font-mono text-xs text-muted-foreground">
            computed <span className="line-through">{total}</span>
          </span>
        </div>
      ) : null}
      {graderMode === "heuristic_fallback" ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge variant="outline" tabIndex={0}>
              Heuristic grading
            </Badge>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            The rubric half of Prompt Quality (20 of 40 points) was scored by the built-in
            heuristic grader because no language model was used. Its evidence starts with
            &quot;Heuristic grader:&quot;.
          </TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  );
}
