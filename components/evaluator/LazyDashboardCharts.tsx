"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardRow } from "@/lib/evaluator/types";

const DashboardCharts = dynamic(() => import("./DashboardCharts").then((module) => module.DashboardCharts), {
  ssr: false,
  loading: () => (
    <div className="grid gap-4 min-[1100px]:grid-cols-2" aria-busy="true">
      <Skeleton className="h-[340px] w-full" />
      <Skeleton className="h-[340px] w-full" />
    </div>
  ),
});

export function LazyDashboardCharts({ rows }: { rows: DashboardRow[] }) {
  return <DashboardCharts rows={rows} />;
}
