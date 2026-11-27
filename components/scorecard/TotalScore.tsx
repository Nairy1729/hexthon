import type { GraderMode } from "@/lib/scoring/types";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONE_STROKE, toneForPercent } from "@/lib/scoring/display";

/** A ring (96 px, or 64 px in a comparison): pass from 75, warn from 50, fail below. Fills once in 600 ms. */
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
  size?: 64 | 96;
}) {
  const SIZE = size;
  const STROKE = size === 96 ? 8 : 6;
  const RADIUS = (SIZE - STROKE) / 2;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  const shown = totalOverridden ?? total;
  const clamped = Math.max(0, Math.min(100, shown));
  const tone = toneForPercent(clamped);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="ledger-ring relative" style={{ width: SIZE, height: SIZE }}>
        <svg
          className="print:hidden"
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
            style={
              {
                "--ring-length": CIRCUMFERENCE,
                "--ring-offset": CIRCUMFERENCE * (1 - clamped / 100),
              } as React.CSSProperties
            }
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            className={`ledger-ring-arc ${TONE_STROKE[tone]}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center print:static print:size-full print:border print:border-foreground">
          <span
            className={`font-mono font-semibold ${size === 96 ? "text-base" : "text-sm"}`}
            data-testid="total-score"
          >
            {shown}
          </span>
          {size === 96 ? <span className="font-mono text-xs text-muted-foreground">/ 100</span> : null}
        </div>
      </div>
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