"use client";

import dynamic from "next/dynamic";
import { ChartSkeleton } from "./ChartSkeleton";

/** Chart bodies load on the client only, so recharts never lands in a route's first-load bundle. */
export const LazyBars = dynamic(() => import("./Bars").then((module) => module.Bars), {
  ssr: false,
  loading: () => <ChartSkeleton shape="bars" />,
});

export const LazyScatterPlot = dynamic(() => import("./ScatterPlot").then((module) => module.ScatterPlot), {
  ssr: false,
  loading: () => <ChartSkeleton shape="scatter" />,
});
