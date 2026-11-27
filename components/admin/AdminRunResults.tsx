"use client";

import { AlertTriangle } from "lucide-react";
import { Accordion } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PublicResultRow } from "@/components/workspace/TestResultRow";
import { formatRunSummary, runTone, type RunTone } from "@/lib/execution/display";
import type { AdminRunDto } from "@/lib/admin/verify";
import { cn } from "@/lib/utils";

const TONE_BORDER: Record<RunTone, string> = {
  pass: "border-l-emerald-600",
  partial: "border-l-amber-500",
  fail: "border-l-red-600",
};

/** Read-only run results with full detail for every test, hidden ones included. */
export function AdminRunResults({ run, title }: { run: AdminRunDto; title: string }) {
  const tone = runTone(run);
  return (
    <section aria-label={title} className={cn("overflow-hidden rounded-lg border border-l-2 border-border", TONE_BORDER[tone])}>
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
        <span className="text-xs font-medium">{title}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {run.failure ? "program failed to run" : formatRunSummary({ ...run, status: run.status })}
        </span>
      </header>
      {run.failure ? (
        <Alert variant="destructive" className="m-3 w-auto">
          <AlertTriangle />
          <AlertTitle className="font-mono text-xs">{run.failure.title}</AlertTitle>
          <AlertDescription>
            <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-red-600/30 bg-red-600/10 p-2 font-mono text-xs">
              {run.failure.stderr.trimEnd()}
            </pre>
          </AlertDescription>
        </Alert>
      ) : run.results.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">This run recorded 0 test results.</p>
      ) : (
        <Accordion type="multiple">
          {run.results.map((result) => (
            <PublicResultRow
              key={result.testCaseId}
              result={{
                testCaseId: result.testCaseId,
                name: result.hidden ? `${result.name} (hidden)` : result.name,
                visibility: "public",
                passed: result.passed,
                status: result.status,
                durationMs: result.durationMs,
                args: result.args,
                expected: result.expected,
                actual: result.actual,
                stdout: result.stdout,
                stderr: result.stderr,
              }}
            />
          ))}
        </Accordion>
      )}
    </section>
  );
}
