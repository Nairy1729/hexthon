"use client";

import { TokenChart } from "@/components/scorecard/TokenChart";
import type { TokenTurnStats } from "@/lib/db/schema";

/**
 * One candidate's per-turn raw-versus-sent chart on the y scale shared by every column. It renders in a
 * `ChartFrame`, which reserves the body height and shows a sized skeleton; the bars load through
 * `LazyBars` (`next/dynamic`, `ssr:false`), so nothing shifts when recharts arrives.
 */
export function CompareTurnChart({ perTurn, yMax }: { perTurn: TokenTurnStats[]; yMax: number }) {
  return <TokenChart perTurn={perTurn} yMax={yMax} height="dense" />;
}
