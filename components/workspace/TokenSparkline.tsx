"use client";

import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import { sparklineRows, type SparkRow } from "@/lib/tokens/meter";
import type { PerTurnStats } from "@/lib/tokens/ledger";

function SparkTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as SparkRow | undefined;
  if (!row) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-2 py-1 font-mono text-xs text-popover-foreground shadow-sm">
      {row.tooltip}
    </div>
  );
}

/**
 * The last 12 turns: prompt tokens sent (indigo) stacked with completion
 * tokens (zinc), and a dashed outline for what the naive request would have
 * cost. The raw bar sits on its own hidden axis so it overlaps the stack.
 */
export function TokenSparkline({ perTurn }: { perTurn: PerTurnStats[] }) {
  const rows = sparklineRows(perTurn);
  if (rows.length === 0) {
    return (
      <p className="flex h-9 items-center text-xs text-muted-foreground">
        Per-turn bars appear after your first prompt.
      </p>
    );
  }
  return (
    <div className="h-9 w-full" role="img" aria-label={`Token use for the last ${rows.length} turns`}>
      <ResponsiveContainer width="100%" height={36}>
        <BarChart data={rows} margin={{ top: 2, right: 0, bottom: 0, left: 0 }} barCategoryGap={3}>
          <XAxis xAxisId="sent" dataKey="label" hide />
          <XAxis xAxisId="raw" dataKey="label" hide />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip content={SparkTooltip} cursor={false} isAnimationActive={false} />
          <Bar
            xAxisId="raw"
            dataKey="raw"
            className="fill-transparent stroke-muted-foreground"
            fill="none"
            stroke="var(--muted-foreground)"
            strokeDasharray="2 2"
            isAnimationActive={false}
          />
          <Bar
            xAxisId="sent"
            dataKey="prompt"
            stackId="sent"
            className="fill-primary"
            fill="var(--primary)"
            isAnimationActive={false}
          />
          <Bar
            xAxisId="sent"
            dataKey="completion"
            stackId="sent"
            className="fill-chart-2"
            fill="var(--chart-2)"
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
