"use client";

import { AlertTriangle, Check, Clock, X } from "lucide-react";
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { countLines, formatDuration, visibleStdout } from "@/lib/execution/display";
import type {
  CandidateHiddenResult,
  CandidatePublicResult,
} from "@/lib/execution/sanitize";

type Status = CandidatePublicResult["status"];

export function StatusIcon({ status, className }: { status: Status; className?: string }) {
  const base = cn("size-3.5 shrink-0", className);
  switch (status) {
    case "passed":
      return (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pass/15 text-pass">
          <Check className={base} aria-label="Passed" />
        </span>
      );
    case "failed":
      return (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fail/15 text-fail">
          <X className={base} aria-label="Failed" />
        </span>
      );
    case "error":
      return (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warn/15 text-warn-ink">
          <AlertTriangle className={base} aria-label="Runtime error" />
        </span>
      );
    case "timed_out":
      return (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warn/15 text-warn-ink">
          <Clock className={base} aria-label="Timed out" />
        </span>
      );
  }
}

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
      <pre className="max-h-40 overflow-auto rounded-md border border-border bg-muted p-2 font-mono text-xs">
        {pretty(value)}
      </pre>
    </div>
  );
}

const STATUS_NOTE: Record<Status, string | null> = {
  passed: null,
  failed: null,
  error: "The program raised an error before returning a result.",
  timed_out: "The process hit the per-test time limit and was stopped.",
};

export function PublicResultRow({
  result,
  highlight = false,
}: {
  result: CandidatePublicResult;
  /** Amber row background: a public test that fails in the post-injection baseline. */
  highlight?: boolean;
}) {
  const stdout = visibleStdout(result.stdout);
  const stdoutLines = countLines(stdout);
  const showActual = result.status === "passed" || result.status === "failed";
  return (
    <AccordionItem value={result.testCaseId} className={cn(highlight && "bg-warn/10")}>
      <AccordionTrigger className="items-center px-3 py-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <StatusIcon status={result.status} />
          <span className="truncate font-mono text-xs">{result.name}</span>
        </span>
        <span className="ml-2 shrink-0 font-mono text-xs text-muted-foreground">
          {formatDuration(result.durationMs)}
        </span>
      </AccordionTrigger>
      <AccordionContent className="px-3">
        <div className="flex flex-col gap-2">
          {STATUS_NOTE[result.status] ? (
            <p className="text-xs text-muted-foreground">{STATUS_NOTE[result.status]}</p>
          ) : null}
          <JsonBlock label="Args" value={result.args} />
          {result.status === "passed" ? (
            <JsonBlock label="Expected and actual" value={result.expected} />
          ) : (
            <div className={cn("grid gap-2", showActual && "grid-cols-2")}>
              <JsonBlock label="Expected" value={result.expected} />
              {showActual ? <JsonBlock label="Actual" value={result.actual} /> : null}
            </div>
          )}
          {result.stderr.trim() !== "" ? (
            <div className="min-w-0">
              <p className="mb-1 text-xs text-muted-foreground">stderr</p>
              <pre className="max-h-40 overflow-auto rounded-md border border-fail/30 bg-fail/10 p-2 font-mono text-xs text-fail">
                {result.stderr.trimEnd()}
              </pre>
            </div>
          ) : null}
          {stdoutLines > 0 ? (
            <details className="min-w-0">
              <summary className="cursor-pointer text-xs text-muted-foreground">
                Output ({stdoutLines} {stdoutLines === 1 ? "line" : "lines"})
              </summary>
              <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-border bg-muted p-2 font-mono text-xs">
                {stdout}
              </pre>
            </details>
          ) : null}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}

export function HiddenResultRow({ result }: { result: CandidateHiddenResult }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
          <StatusIcon status={result.status} />
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{result.label}</span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">
            {formatDuration(result.durationMs)}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent>Hidden test details are available to evaluators</TooltipContent>
    </Tooltip>
  );
}
