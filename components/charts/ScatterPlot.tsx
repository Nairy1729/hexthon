"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { ChartLegend, useHiddenSeries } from "./ChartLegend";
import { ChartTooltip, placeTooltip, type TooltipModel } from "./ChartTooltip";
import { useAnimateOnce, useChartColors, useElementSize, type ChartColors } from "./hooks";
import { MARKER_SHAPES, labelWidth, linear, markerPath, niceTicks, thinTicks, type MarkerShape } from "./scale";
import { CHART_FONT_FAMILY, CHART_FONT_SIZE } from "./theme";

export type ScatterDatum = {
  id: string;
  x: number;
  y: number;
  /** Sizes the marker (radius 4 to 9px). */
  size: number;
  group: string;
  tooltip: TooltipModel;
  /** Read by screen readers when the point receives keyboard focus. */
  announcement: string;
};

export type ScatterQuadrants = { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };

export type ScatterPlotProps = {
  width: number;
  height: number;
  points: ScatterDatum[];
  /** At least this x maximum; the axis extends to fit the data. */
  xMin?: number;
  yDomain: [number, number];
  xLabel: string;
  yLabel: string;
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  medianX: number | null;
  medianY: number | null;
  /** Corner labels, shown only from a 900px container; give a caption fallback below it. */
  quadrants?: ScatterQuadrants;
  onSelect: (id: string) => void;
  ariaLabel: string;
};

const GROUP_COLORS: Array<keyof ChartColors> = ["chart1", "chart3", "chart4", "chart2", "chart5"];
const LEGEND_HEIGHT = 28;
const MARGIN = { top: 22, right: 12, bottom: 40 };

type Placed = ScatterDatum & { cx: number; cy: number; r: number; color: string; shape: MarkerShape };

/** Scatter with a marker shape and colour per group, dashed medians, quadrant labels and arrow-key navigation. */
export function ScatterPlot({
  width,
  height,
  points,
  xMin = 0,
  yDomain,
  xLabel,
  yLabel,
  formatX,
  formatY,
  medianX,
  medianY,
  quadrants,
  onSelect,
  ariaLabel,
}: ScatterPlotProps) {
  const colors = useChartColors();
  const animate = useAnimateOnce();
  const { hidden, toggle } = useHiddenSeries();
  const legend = useElementSize<HTMLDivElement>();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipSize, setTipSize] = useState({ width: 0, height: 0 });
  const instructionsId = useId();

  const groups = useMemo(() => [...new Set(points.map((point) => point.group))].sort(), [points]);
  const style = (group: string) => {
    const index = Math.max(0, groups.indexOf(group));
    return { color: colors[GROUP_COLORS[index % GROUP_COLORS.length] ?? "chart1"], shape: MARKER_SHAPES[index % MARKER_SHAPES.length] ?? "circle" };
  };

  const legendHeight = groups.length > 1 ? (legend.size?.height ?? LEGEND_HEIGHT) : 0;
  const svgHeight = Math.max(120, height - legendHeight);
  const yTicks = niceTicks(yDomain[0], yDomain[1]);
  const left = Math.max(...yTicks.map((tick) => labelWidth(formatY(tick)))) + 12;
  const plotWidth = Math.max(40, width - left - MARGIN.right);
  const plotHeight = Math.max(40, svgHeight - MARGIN.top - MARGIN.bottom);
  const xMax = Math.max(xMin, ...points.map((point) => point.x));
  const xTicks = niceTicks(0, xMax, plotWidth < 320 ? 4 : 5);
  const xDomain: [number, number] = [xTicks[0] ?? 0, xTicks[xTicks.length - 1] ?? 1];
  const yDomainNice: [number, number] = [yTicks[0] ?? 0, yTicks[yTicks.length - 1] ?? 1];
  const x = linear(xDomain, [left, left + plotWidth]);
  const y = linear(yDomainNice, [MARGIN.top + plotHeight, MARGIN.top]);
  const xTickLabels = thinTicks(xTicks, plotWidth, Math.max(...xTicks.map((tick) => labelWidth(formatX(tick)))));

  const sizes = points.map((point) => point.size);
  const sizeMin = Math.min(...sizes);
  const sizeSpan = Math.max(...sizes) - sizeMin || 1;
  const visible: Placed[] = points
    .filter((point) => !hidden.has(point.group))
    .map((point) => ({
      ...point,
      ...style(point.group),
      cx: x(point.x),
      cy: y(point.y),
      r: 4 + 5 * Math.sqrt((point.size - sizeMin) / sizeSpan),
    }));
  const drawOrder = [...visible].sort((a, b) => b.r - a.r);
  const byX = [...visible].sort((a, b) => a.x - b.x || a.y - b.y);
  const byY = [...visible].sort((a, b) => a.y - b.y || a.x - b.x);

  const activeId = focusedId ?? hoveredId;
  const active = visible.find((point) => point.id === activeId) ?? null;
  const focused = visible.find((point) => point.id === focusedId) ?? null;

  useLayoutEffect(() => {
    const element = tipRef.current;
    if (!element) return;
    const next = { width: element.offsetWidth, height: element.offsetHeight };
    setTipSize((previous) => (previous.width === next.width && previous.height === next.height ? previous : next));
  }, [activeId]);

  const move = (list: Placed[], step: number) => {
    if (list.length === 0) return;
    const index = list.findIndex((point) => point.id === focusedId);
    const next = index === -1 ? 0 : Math.max(0, Math.min(list.length - 1, index + step));
    setFocusedId(list[next]?.id ?? null);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(byX, 1),
      ArrowLeft: () => move(byX, -1),
      ArrowUp: () => move(byY, 1),
      ArrowDown: () => move(byY, -1),
      Home: () => setFocusedId(byX[0]?.id ?? null),
      End: () => setFocusedId(byX[byX.length - 1]?.id ?? null),
      Escape: () => setFocusedId(null),
    };
    if (event.key === "Enter" || event.key === " ") {
      if (focused) {
        event.preventDefault();
        onSelect(focused.id);
      }
      return;
    }
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const position = active
    ? placeTooltip({ x: active.cx, y: active.cy + legendHeight }, tipSize, { width, height })
    : null;
  const quadrantClass = "hidden @min-[900px]:inline";
  const textProps = { fill: colors.mutedForeground, fontSize: CHART_FONT_SIZE };

  return (
    <div className="relative font-mono text-[13px] tabular-nums" style={{ width, height }}>
      {groups.length > 1 ? (
        <div ref={legend.ref} className="flex min-h-7 items-center">
          <ChartLegend
            items={groups.map((group) => ({ key: group, label: group, ...style(group) }))}
            hidden={hidden}
            onToggle={toggle}
          />
        </div>
      ) : null}
      <svg
        width={width}
        height={svgHeight}
        role="group"
        aria-roledescription="scatter plot"
        aria-label={ariaLabel}
        aria-describedby={instructionsId}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          if (focusedId === null && event.currentTarget.matches(":focus-visible")) setFocusedId(byX[0]?.id ?? null);
        }}
        onBlur={() => setFocusedId(null)}
        className="block outline-none"
        fontFamily={CHART_FONT_FAMILY}
        fontSize={CHART_FONT_SIZE}
      >
        <line
          x1={left}
          x2={left + plotWidth}
          y1={MARGIN.top + plotHeight}
          y2={MARGIN.top + plotHeight}
          stroke={colors.border}
          shapeRendering="crispEdges"
        />
        {yTicks.map((tick) => (
          <text key={`y-${tick}`} x={left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" {...textProps}>
            {formatY(tick)}
          </text>
        ))}
        {xTickLabels.map((tick) => (
          <text key={`x-${tick}`} x={x(tick)} y={MARGIN.top + plotHeight + 16} textAnchor="middle" {...textProps}>
            {formatX(tick)}
          </text>
        ))}
        <text x={0} y={12} {...textProps}>
          {yLabel}
        </text>
        <text x={left + plotWidth} y={svgHeight - 4} textAnchor="end" {...textProps}>
          {xLabel}
        </text>
        {medianX !== null ? (
          <line
            x1={x(medianX)}
            x2={x(medianX)}
            y1={MARGIN.top}
            y2={MARGIN.top + plotHeight}
            stroke={colors.chart2}
            strokeDasharray="4 4"
            shapeRendering="crispEdges"
          />
        ) : null}
        {medianY !== null ? (
          <line
            x1={left}
            x2={left + plotWidth}
            y1={y(medianY)}
            y2={y(medianY)}
            stroke={colors.chart2}
            strokeDasharray="4 4"
            shapeRendering="crispEdges"
          />
        ) : null}
        {quadrants ? (
          <g aria-hidden>
            <text className={quadrantClass} x={left + 6} y={MARGIN.top + 14} {...textProps}>
              {quadrants.topLeft}
            </text>
            <text className={quadrantClass} x={left + plotWidth - 6} y={MARGIN.top + 14} textAnchor="end" {...textProps}>
              {quadrants.topRight}
            </text>
            <text className={quadrantClass} x={left + 6} y={MARGIN.top + plotHeight - 8} {...textProps}>
              {quadrants.bottomLeft}
            </text>
            <text className={quadrantClass} x={left + plotWidth - 6} y={MARGIN.top + plotHeight - 8} textAnchor="end" {...textProps}>
              {quadrants.bottomRight}
            </text>
          </g>
        ) : null}
        <g>
          {drawOrder.map((point) => {
            const enlarged = point.id === activeId;
            return (
              <path
                key={point.id}
                d={markerPath(point.shape, point.cx, point.cy, enlarged ? point.r * 1.35 : point.r)}
                fill={point.color}
                fillOpacity={0.85}
                stroke={colors.card}
                strokeWidth={1}
                className={cn("cursor-pointer", animate && "animate-in fade-in-0 duration-500")}
                onMouseEnter={() => setHoveredId(point.id)}
                onMouseLeave={() => setHoveredId((current) => (current === point.id ? null : current))}
                onClick={() => onSelect(point.id)}
              />
            );
          })}
        </g>
        {focused ? (
          <circle cx={focused.cx} cy={focused.cy} r={focused.r * 1.35 + 4} fill="none" stroke={colors.chart1} strokeWidth={2} />
        ) : null}
      </svg>
      <p id={instructionsId} className="sr-only">
        Use the arrow keys to move between points and Enter to open one.
      </p>
      <p className="sr-only" aria-live="polite">
        {focused ? focused.announcement : ""}
      </p>
      {active && position ? (
        <div
          ref={tipRef}
          className="absolute z-10"
          style={{ left: position.left, top: position.top, visibility: tipSize.width === 0 ? "hidden" : "visible" }}
        >
          <ChartTooltip model={active.tooltip} maxWidth={Math.max(160, width - 8)} />
        </div>
      ) : null}
    </div>
  );
}
