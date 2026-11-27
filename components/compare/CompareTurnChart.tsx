"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { TokenTurnStats } from "@/lib/db/schema";

export const COMPARE_CHART_HEIGHT = 140;

/** The skeleton and the chart share one fixed height, so the comparison does not shift when recharts loads. */
const TokenChart = dynamic(() => import("@/components/scorecard/TokenChart").then((module) => module.TokenChart), {
  ssr: false,
  loading: () => <Skeleton className="w-full" style={{ height: COMPARE_CHART_HEIGHT }} />,
});

/** One candidate's per-turn raw-versus-sent chart, on the y scale shared by every column. */
export function CompareTurnChart({ perTurn, yMax }: { perTurn: TokenTurnStats[]; yMax: number }) {
  return (
    <div className="w-full" style={{ height: COMPARE_CHART_HEIGHT }}>
      <TokenChart perTurn={perTurn} yMax={yMax} height={COMPARE_CHART_HEIGHT} />
    </div>
  );
}
