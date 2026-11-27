"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReplayData } from "@/lib/replay/build";

/** A placeholder with the player's final height, so the page does not jump when the editor loads. */
export function ReplaySkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-[480px] w-full" />
    </div>
  );
}

const ReplayPlayer = dynamic(() => import("./ReplayPlayer").then((module) => module.ReplayPlayer), {
  ssr: false,
  loading: () => <ReplaySkeleton />,
});

export function ReplayLoader({ data }: { data: ReplayData }) {
  return <ReplayPlayer data={data} />;
}
