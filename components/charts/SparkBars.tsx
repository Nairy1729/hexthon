"use client";

import { Bar, BarChart, Tooltip, XAxis, YAxis } from "recharts";
import { rechartsTooltip, type TooltipModel } from "./ChartTooltip";
import { useAnimateOnce, useChartColors, useElementSize } from "./hooks";
import { MOUNT_ANIMATION_MS } from "./theme";

export type SparkDatum = {
  label: string;
  /** Prompt tokens sent. */
  prompt: number;
  completion: number;
  /** What the naive request would have cost, drawn as a dashed outline behind the stack. */
  raw: number;
  tooltip: TooltipModel;
};

const HEIGHT = 36;

/** A 36px bar sparkline without frame chrome: prompt stacked with completion, raw as a dashed outline. */
export function SparkBars({ data, ariaLabel }: { data: SparkDatum[]; ariaLabel: string }) {
  const colors = useChartColors();
  const animate = useAnimateOnce();
  const { ref, size } = useElementSize<HTMLDivElement>();
  const content = rechartsTooltip<SparkDatum>((row) => row.tooltip);

  return (
    <div ref={ref} className="h-9 w-full min-w-0" role="img" aria-label={ariaLabel}>
      {size ? (
        <BarChart width={size.width} height={HEIGHT} data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }} barCategoryGap={3}>
          <XAxis xAxisId="sent" dataKey="label" hide />
          <XAxis xAxisId="raw" dataKey="label" hide />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip
            content={content}
            cursor={false}
            isAnimationActive={false}
            allowEscapeViewBox={{ x: false, y: true }}
            wrapperStyle={{ outline: "none", zIndex: 20 }}
          />
          <Bar
            xAxisId="raw"
            dataKey="raw"
            fill="none"
            stroke={colors.chart2}
            strokeDasharray="2 2"
            isAnimationActive={animate}
            animationDuration={MOUNT_ANIMATION_MS}
          />
          <Bar
            xAxisId="sent"
            dataKey="prompt"
            stackId="sent"
            fill={colors.chart1}
            isAnimationActive={animate}
            animationDuration={MOUNT_ANIMATION_MS}
          />
          <Bar
            xAxisId="sent"
            dataKey="completion"
            stackId="sent"
            fill={colors.chart2}
            isAnimationActive={animate}
            animationDuration={MOUNT_ANIMATION_MS}
          />
        </BarChart>
      ) : null}
    </div>
  );
}
