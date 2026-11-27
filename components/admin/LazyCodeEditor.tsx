"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Loads Monaco only when the reference editor mounts, so the admin editor shell stays light. */
export const CodeEditor = dynamic(() => import("./CodeEditor").then((module) => module.CodeEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px] w-full rounded-none" />,
});
