"use client";

import { SparkBars, type SparkDatum } from "@/components/charts/SparkBars";
import { formatInt } from "@/lib/format/number";
import { sparklineRows } from "@/lib/tokens/meter";
import type { PerTurnStats } from "@/lib/tokens/ledger";

/**
 * The last 12 turns: prompt tokens sent stacked with completion tokens, and a
 * dashed outline for what the naive request would have cost.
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
  const turns = perTurn.slice(-rows.length);
  const data: SparkDatum[] = rows.map((row, index) => {
    const turn = turns[index];
    const techniques = turn && turn.techniques.length > 0 ? turn.techniques.join(", ") : "none";
    return {
      label: row.label,
      prompt: row.prompt,
      completion: row.completion,
      raw: row.raw,
      tooltip: {
        title: `Turn ${row.turn}`,
        rows: [
          { label: "sent", value: formatInt(row.prompt) },
          { label: "completion", value: formatInt(row.completion) },
          { label: "raw", value: formatInt(row.raw) },
          { label: "saved", value: formatInt(turn?.saved ?? Math.max(0, row.raw - row.prompt)) },
          { label: "techniques", value: techniques },
        ],
      },
    };
  });
  return <SparkBars data={data} ariaLabel={`Token use for the last ${rows.length} turns`} />;
}
