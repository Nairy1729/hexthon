"use client";

import type { ChartHeight } from "@/components/charts/theme";
import type { TokenTurnStats } from "@/lib/db/schema";
import { TokenChart } from "./TokenChart";

/** TokenChart; its frame reserves the body height and recharts loads on the client only, so the page does not shift. */
export function LazyTokenChart({
  perTurn,
  yMax,
  height = "dense",
  emptyMessage,
}: {
  perTurn: TokenTurnStats[];
  yMax?: number;
  height?: ChartHeight;
  emptyMessage?: string;
}) {
  return <TokenChart perTurn={perTurn} yMax={yMax} height={height} emptyMessage={emptyMessage} />;
}
