"use client";

import { useId } from "react";
import { Bar, BarChart, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import { formatCompact } from "@/lib/format/number";
import { ChartLegend, useHiddenSeries } from "./ChartLegend";
import { rechartsTooltip, type TooltipRow } from "./ChartTooltip";
import { useAnimateOnce, useChartColors, useElementSize } from "./hooks";
import { labelWidth, niceTicks, truncateLabel } from "./scale";
import { CHART_FONT_FAMILY, CHART_FONT_SIZE, MOUNT_ANIMATION_MS, type SeriesColorKey } from "./theme";

export type BarSeries = {
  key: string;
  label: string;
  color: SeriesColorKey;
  /** Series sharing a stack id stack; different ids sit side by side. */
  stack: string;
  variant?: "solid" | "hatched";
};

type Row = Record<string, unknown>;

export type BarsProps = {
  width: number;
  height: number;
  data: readonly Row[];
  categoryKey: string;
  series: BarSeries[];
  /** Pin the y axis so several charts share one scale. */
  yMax?: number;
  formatValue: (value: number) => string;
  /** Print the stack total of the visible series above each category. */
  totals?: boolean;
  /** `truncate` keeps every category label, shortened; `thin` drops labels that would collide. */
  categoryTicks?: "truncate" | "thin";
  tooltipTitle?: (row: Row) => string;
  tooltipExtra?: (row: Row) => TooltipRow[];
};

const LEGEND_HEIGHT = 28;
const TOTAL_KEY = "__total";
const TOTAL_LABEL_KEY = "__totalLabel";

const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** Stacked and/or grouped bars with an interactive legend, nice ticks, no gridlines and the shared tooltip. */
export function Bars({
  width,
  height,
  data,
  categoryKey,
  series,
  yMax,
  formatValue,
  totals = false,
  categoryTicks = "truncate",
  tooltipTitle,
  tooltipExtra,
}: BarsProps) {
  const colors = useChartColors();
  const animate = useAnimateOnce();
  const { hidden, toggle } = useHiddenSeries();
  const legend = useElementSize<HTMLDivElement>();
  const patternId = `hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const visible = series.filter((item) => !hidden.has(item.key));
  const rows: Row[] = data.map((row) => {
    const total = visible.reduce((sum, item) => sum + num(row[item.key]), 0);
    return { ...row, [TOTAL_KEY]: total, [TOTAL_LABEL_KEY]: formatValue(total) };
  });

  const stackMax = Math.max(
    0,
    ...rows.map((row) => {
      const byStack = new Map<string, number>();
      for (const item of visible) byStack.set(item.stack, (byStack.get(item.stack) ?? 0) + num(row[item.key]));
      return Math.max(0, ...byStack.values());
    }),
  );
  const yTicks = niceTicks(0, Math.max(yMax ?? 0, stackMax, 1));
  const yTop = yTicks[yTicks.length - 1] ?? 1;
  const yAxisWidth = Math.ceil(Math.max(...yTicks.map((tick) => labelWidth(formatCompact(tick))))) + 10;
  const legendHeight = series.length > 1 ? (legend.size?.height ?? LEGEND_HEIGHT) : 0;
  const chartHeight = Math.max(80, height - legendHeight);
  const plotWidth = Math.max(40, width - yAxisWidth - 8);
  const maxChars = Math.max(2, Math.floor((plotWidth / Math.max(1, rows.length) - 8) / 7.8));
  const fill = (item: BarSeries) => (item.variant === "hatched" ? `url(#${patternId})` : colors[item.color]);
  const lastVisible = visible[visible.length - 1]?.key;
  const tick = { fill: colors.mutedForeground, fontSize: CHART_FONT_SIZE, fontFamily: CHART_FONT_FAMILY };

  const content = rechartsTooltip<Row>((row) => {
    const lines: TooltipRow[] = visible.map((item) => ({
      label: item.label,
      value: formatValue(num(row[item.key])),
      color: colors[item.color],
      variant: item.variant === "hatched" ? "hatched" : "solid",
    }));
    if (totals) lines.push({ label: "Total", value: formatValue(num(row[TOTAL_KEY])) });
    return {
      title: tooltipTitle ? tooltipTitle(row) : String(row[categoryKey] ?? ""),
      rows: [...lines, ...(tooltipExtra?.(row) ?? [])],
    };
  }, Math.max(160, width - 8));

  return (
    <div className="font-mono text-[13px] tabular-nums" style={{ width, height }}>
      {series.length > 1 ? (
        <div ref={legend.ref} className="flex min-h-7 items-center">
          <ChartLegend
            items={series.map((item) => ({
              key: item.key,
              label: item.label,
              color: colors[item.color],
              variant: item.variant === "hatched" ? "hatched" : "solid",
            }))}
            hidden={hidden}
            onToggle={toggle}
          />
        </div>
      ) : null}
      <BarChart
        width={width}
        height={chartHeight}
        data={rows}
        margin={{ top: totals ? 20 : 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="20%"
        barGap={2}
      >
        <defs>
          <pattern id={patternId} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={5} stroke={colors.chart1} strokeWidth={2} />
          </pattern>
        </defs>
        <XAxis
          dataKey={categoryKey}
          tickLine={false}
          axisLine={{ stroke: colors.border }}
          tick={tick}
          interval={categoryTicks === "thin" ? "preserveStartEnd" : 0}
          minTickGap={12}
          tickFormatter={(value: unknown) => (categoryTicks === "truncate" ? truncateLabel(String(value), maxChars) : String(value))}
        />
        <YAxis
          type="number"
          domain={[0, yTop]}
          ticks={yTicks}
          tickFormatter={(value: number) => formatCompact(value)}
          tickLine={false}
          axisLine={false}
          tick={tick}
          width={yAxisWidth}
        />
        <Tooltip
          content={content}
          cursor={{ fill: colors.muted }}
          isAnimationActive={false}
          allowEscapeViewBox={{ x: false, y: false }}
          wrapperStyle={{ outline: "none", zIndex: 10 }}
        />
        {series.map((item) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stackId={item.stack}
            fill={fill(item)}
            stroke={item.variant === "hatched" ? colors[item.color] : undefined}
            hide={hidden.has(item.key)}
            isAnimationActive={animate}
            animationDuration={MOUNT_ANIMATION_MS}
          >
            {totals && item.key === lastVisible ? (
              <LabelList dataKey={TOTAL_LABEL_KEY} position="top" fill={colors.mutedForeground} fontSize={CHART_FONT_SIZE} />
            ) : null}
          </Bar>
        ))}
      </BarChart>
    </div>
  );
}
