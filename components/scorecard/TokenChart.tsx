"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { TokenTurnStats } from "@/lib/db/schema";
import { int } from "@/lib/tokens/meter";

type Row = { label: string; raw: number; sent: number; saved: number; techniques: string };

const TICK = { fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--muted-foreground)" };

function ChartTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as Row | undefined;
  if (!row) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-2 py-1 font-mono text-xs text-popover-foreground">
      {`${row.label} · raw ${int(row.raw)} · sent ${int(row.sent)} · saved ${int(row.saved)} · ${row.techniques}`}
    </div>
  );
}

/** Raw (what a naive full-history request would cost) against sent, per turn. */
export function TokenChart({
  perTurn,
  yMax,
  height = 160,
}: {
  perTurn: TokenTurnStats[];
  /** Pin the y axis so charts in a comparison share one scale. */
  yMax?: number;
  height?: number;
}) {
  const rows: Row[] = perTurn.map((turn) => ({
    label: `T${turn.turnIndex + 1}`,
    raw: turn.raw,
    sent: turn.sent,
    saved: turn.saved,
    techniques: turn.techniques.length > 0 ? turn.techniques.join(", ") : "none",
  }));
  return (
    <>
    <div
      className="w-full print:hidden"
      style={{ height }}
      role="img"
      aria-label={`Raw against sent prompt tokens for ${rows.length} turns`}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={44} domain={[0, yMax ?? "auto"]} />
          <Tooltip content={ChartTooltip} cursor={{ fill: "var(--muted)" }} isAnimationActive={false} />
          <Legend
            iconType="square"
            iconSize={8}
            wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
          />
          <Bar
            dataKey="raw"
            name="raw (naive request)"
            className="fill-chart-2"
            fill="var(--chart-2)"
            isAnimationActive={false}
          />
          <Bar
            dataKey="sent"
            name="sent (after techniques)"
            className="fill-chart-1"
            fill="var(--chart-1)"
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <table className="hidden w-full border border-border font-mono text-xs print:table">
      <caption className="text-left">Prompt tokens per turn: raw (naive request) against sent</caption>
      <thead>
        <tr className="border-b border-border text-left">
          <th className="px-2 py-1">Turn</th>
          <th className="px-2 py-1 text-right">Raw</th>
          <th className="px-2 py-1 text-right">Sent</th>
          <th className="px-2 py-1 text-right">Saved</th>
          <th className="px-2 py-1">Techniques</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className="border-b border-border">
            <td className="px-2 py-1">{row.label}</td>
            <td className="px-2 py-1 text-right">{int(row.raw)}</td>
            <td className="px-2 py-1 text-right">{int(row.sent)}</td>
            <td className="px-2 py-1 text-right">{int(row.saved)}</td>
            <td className="px-2 py-1">{row.techniques}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </>
  );
}
