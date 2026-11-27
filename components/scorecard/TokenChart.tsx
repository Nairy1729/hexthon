"use client";

import { ChartFrame } from "@/components/charts/ChartFrame";
import type { BarSeries } from "@/components/charts/Bars";
import { LazyBars } from "@/components/charts/lazy";
import type { ChartColumn } from "@/components/charts/summary";
import type { ChartHeight } from "@/components/charts/theme";
import type { TokenTurnStats } from "@/lib/db/schema";
import { formatInt, formatPct } from "@/lib/format/number";

type Row = {
  label: string;
  raw: number;
  sent: number;
  /** Sent tokens not served from the cache. */
  fresh: number;
  cached: number;
  saved: number;
  techniques: string;
};

const SERIES: BarSeries[] = [
  { key: "raw", label: "raw (naive request)", color: "chart2", stack: "raw" },
  { key: "fresh", label: "sent, uncached", color: "chart1", stack: "sent" },
  { key: "cached", label: "sent, cached", color: "chart1", stack: "sent", variant: "hatched" },
];

const COLUMNS: ChartColumn<Row>[] = [
  { key: "label", header: "Turn" },
  { key: "raw", header: "Raw", format: (_, row) => formatInt(row.raw) },
  { key: "sent", header: "Sent", format: (_, row) => formatInt(row.sent) },
  { key: "cached", header: "Cached", format: (_, row) => formatInt(row.cached) },
  { key: "saved", header: "Saved", format: (_, row) => formatInt(row.saved) },
  { key: "techniques", header: "Techniques" },
];

/** Raw (what a naive full-history request would cost) against sent, per turn, with the cached part of sent hatched. */
export function TokenChart({
  perTurn,
  yMax,
  height = "dense",
  emptyMessage = "No prompts were sent, so there is nothing to chart.",
}: {
  perTurn: TokenTurnStats[];
  /** Pin the y axis so charts in a comparison share one scale. */
  yMax?: number;
  height?: ChartHeight;
  emptyMessage?: string;
}) {
  const rows: Row[] = perTurn.map((turn) => {
    const cached = Math.max(0, Math.min(turn.cached ?? 0, turn.sent));
    return {
      label: `T${turn.turnIndex + 1}`,
      raw: turn.raw,
      sent: turn.sent,
      fresh: turn.sent - cached,
      cached,
      saved: turn.saved,
      techniques: turn.techniques.length > 0 ? turn.techniques.join(", ") : "none",
    };
  });
  const rawTotal = rows.reduce((sum, row) => sum + row.raw, 0);
  const sentTotal = rows.reduce((sum, row) => sum + row.sent, 0);
  const summary =
    rows.length === 0
      ? undefined
      : `Prompt tokens for ${formatInt(rows.length)} ${rows.length === 1 ? "turn" : "turns"}: ${formatInt(rawTotal)} raw against ${formatInt(sentTotal)} sent` +
        (rawTotal > 0 ? `, ${formatPct(Math.max(0, ((rawTotal - sentTotal) / rawTotal) * 100))} fewer.` : ".");

  return (
    <ChartFrame
      title="Prompt tokens per turn"
      description="Raw (naive request) against sent after techniques; the hatched part of sent was served from the cache."
      height={height}
      data={rows}
      columns={COLUMNS}
      summary={summary}
      emptyMessage={emptyMessage}
    >
      {({ width, height: bodyHeight }) => (
        <LazyBars
          width={width}
          height={bodyHeight}
          data={rows}
          categoryKey="label"
          series={SERIES}
          yMax={yMax}
          formatValue={formatInt}
          categoryTicks="thin"
          tooltipTitle={(row) => `Turn ${String(row.label).slice(1)}`}
          tooltipExtra={(row) => [
            { label: "saved", value: formatInt(typeof row.saved === "number" ? row.saved : 0) },
            { label: "techniques", value: String(row.techniques ?? "none") },
          ]}
        />
      )}
    </ChartFrame>
  );
}
