"use client";

import dynamic from "next/dynamic";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { DefectDetails } from "@/lib/scoring/view";

const DiffViewer = dynamic(
  () => import("@/components/workspace/DiffViewer").then((module) => module.DiffViewer),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);

/** Evaluator only: which defect was injected, and the code before and after. */
export function DefectCard({
  defect,
  language,
}: {
  defect: DefectDetails;
  language: "python" | "javascript";
}) {
  return (
    <section aria-labelledby="injected-defect" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="injected-defect" className="text-sm font-medium">
          Injected defect
        </h2>
        <span className="font-mono text-xs text-muted-foreground">
          {defect.key} · {defect.baselineFailed} of {defect.baselineTotal} tests failed after injection
        </span>
      </div>
      <div className="flex flex-col gap-2 border border-border p-3">
        <p className="text-sm font-medium">{defect.title}</p>
        <p className="text-sm text-muted-foreground">{defect.description}</p>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted-foreground">Localization keywords</span>
          {defect.keywords.map((keyword) => (
            <Badge key={keyword} variant="outline" className="font-mono">
              {keyword}
            </Badge>
          ))}
        </div>
      </div>
      <div className="flex flex-col border border-border">
        <div className="flex h-8 items-center justify-between border-b border-border px-3">
          <span className="font-mono text-xs text-muted-foreground">Before injection</span>
          <span className="font-mono text-xs text-muted-foreground">After injection</span>
        </div>
        <div className="h-[320px]">
          <DiffViewer
            original={defect.preInjectionCode}
            modified={defect.mutatedCode}
            language={language}
            sideBySide
          />
        </div>
      </div>
    </section>
  );
}