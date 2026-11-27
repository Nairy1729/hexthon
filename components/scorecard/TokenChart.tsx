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
    <div className="rounded-md border border-border bg-popover px-2 py-1 font-mono text-xs text-popover-foreground shadow-sm">
      {`${row.label} · raw ${int(row.raw)} · sent ${int(row.sent)} · saved ${int(row.saved)} · ${row.techniques}`}
    </div>
  );
}

/** Raw (what a naive full-history request would cost) against sent, per turn. */
export function TokenChart({ perTurn }: { perTurn: TokenTurnStats[] }) {
  const rows: Row[] = perTurn.map((turn) => ({
    label: `T${turn.turnIndex + 1}`,
    raw: turn.raw,
    sent: turn.sent,
    saved: turn.saved,
    techniques: turn.techniques.length > 0 ? turn.techniques.join(", ") : "none",
  }));
  return (
    <div
      className="h-40 w-full"
      role="img"
      aria-label={`Raw against sent prompt tokens for ${rows.length} turns`}
    >
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={44} />
          <Tooltip content={ChartTooltip} cursor={{ fill: "var(--muted)" }} isAnimationActive={false} />
          <Legend
            iconType="square"
            iconSize={8}
            wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
          />
          <Bar
            dataKey="raw"
            name="raw (naive request)"
            className="fill-chart-1"
            fill="var(--chart-1)"
            isAnimationActive={false}
          />
          <Bar
            dataKey="sent"
            name="sent (after techniques)"
            className="fill-primary"
            fill="var(--primary)"
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
