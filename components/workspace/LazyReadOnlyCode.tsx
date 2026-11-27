"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Loads Monaco only when the code view mounts, so closed-session pages stay light. */
export const ReadOnlyCode = dynamic(() => import("./ReadOnlyCode").then((module) => module.ReadOnlyCode), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-none" />,
});
