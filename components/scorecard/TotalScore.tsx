import type { GraderMode } from "@/lib/scoring/types";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONE_STROKE, toneForPercent } from "@/lib/scoring/display";

const SIZE = 96;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A 96 px ring: emerald from 75, amber from 50, red below. */
export function TotalScore({
  total,
  totalOverridden = null,
  graderMode,
}: {
  total: number;
  /** The total with evaluator overrides applied; shown instead of `total` when set. */
  totalOverridden?: number | null;
  graderMode: GraderMode | null;
}) {
  const shown = totalOverridden ?? total;
  const clamped = Math.max(0, Math.min(100, shown));
  const tone = toneForPercent(clamped);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative size-24">
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={`Total score ${shown} out of 100`}
        >
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            className="stroke-muted"
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - clamped / 100)}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            className={TONE_STROKE[tone]}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-base font-semibold" data-testid="total-score">
            {shown}
          </span>
          <span className="font-mono text-xs text-muted-foreground">/ 100</span>
        </div>
      </div>
      {totalOverridden !== null ? (
        <div className="flex flex-col items-center gap-1">
          <Badge variant="outline" className="border-indigo-600/40 text-indigo-700 dark:text-indigo-400">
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