"use client";

import type { DashboardRow } from "@/lib/evaluator/types";
import { DashboardCharts } from "./DashboardCharts";

/** The chart frames render with the page; each chart body (and recharts) loads lazily on the client. */
export function LazyDashboardCharts({ rows }: { rows: DashboardRow[] }) {
  return <DashboardCharts rows={rows} />;
}
