"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { TokenTurnStats } from "@/lib/db/schema";

const TokenChart = dynamic(() => import("./TokenChart").then((module) => module.TokenChart), {
  ssr: false,
  loading: () => <Skeleton className="w-full" style={{ height: 160 }} />,
});

/** TokenChart loaded on the client only, with a placeholder of the same height so the page does not shift. */
export function LazyTokenChart({ perTurn, yMax, height = 160 }: { perTurn: TokenTurnStats[]; yMax?: number; height?: number }) {
  return (
    <div style={{ minHeight: height }}>
      <TokenChart perTurn={perTurn} yMax={yMax} height={height} />
    </div>
  );
}
