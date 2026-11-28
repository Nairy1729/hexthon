"use client";

import { AlertTriangle, ChevronDown, ChevronUp, History, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Accordion } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CelebrationCanvas } from "@/components/ui/CelebrationCanvas";
import { sound } from "@/lib/audio/sound";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatDuration,
  formatRelativeTime,
  formatRunOption,
  formatRunSummary,
  runTone,
  type RunTone,
} from "@/lib/execution/display";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import type { RunError } from "@/lib/stores/workspace";
import { cn } from "@/lib/utils";
import { HiddenResultRow, PublicResultRow } from "./TestResultRow";
import { useWorkspaceStore, useWorkspaceStoreApi } from "./workspace-store";

export const RESULTS_HEADER_PX = 40;

const TONE_BORDER: Record<RunTone, string> = {
  pass: "border-l-pass",
  partial: "border-l-warn",
  fail: "border-l-fail",
};

function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function RunErrorAlert({ error, onRetry }: { error: RunError; onRetry: () => void }) {
  let title: string;
  let detail: string;
  let retry = true;
  switch (error.kind) {
    case "executor_unavailable":
      title = "Code executor unavailable";
      detail = `${error.message} ${error.hint}.`;
      break;
    case "timeout":
      title = "Run stopped after 45 seconds";
      detail = error.message;
      break;
    case "too_large":
      title = "Code is larger than 50 KB";
      detail = `Runs accept at most ${Math.round(error.maxBytes / 1024)} KB of code. Shorten the file and run again.`;
      retry = false;
      break;
    case "closed":
      title = "This session is closed";
      detail = "Runs are disabled once a session is submitted or expired.";
      retry = false;
      break;
    case "request":
      title = "The run did not finish";
      detail = error.message;
      break;
  }
  return (
    <Alert variant="destructive" className="m-3 w-auto">
      <AlertTriangle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{detail}</p>
        {retry ? (
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onRetry}>
            <RotateCw />
            Retry
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function ProgramFailure({ failure }: { failure: NonNullable<CandidateRunDto["failure"]> }) {
  return (
    <Alert variant="destructive" className="m-3 w-auto">
      <AlertTriangle />
      <AlertTitle className="font-mono text-xs">{failure.title}</AlertTitle>
      <AlertDescription>
        <p>The program could not run, so no tests were scored.</p>
        <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-fail/30 bg-fail/10 p-2 font-mono text-xs text-fail">
          {failure.stderr.trimEnd()}
        </pre>
      </AlertDescription>
    </Alert>
  );
}

function RunRows({ run }: { run: CandidateRunDto }) {
  if (run.results.length === 0) {
    return (
      <p className="px-3 py-3 text-sm text-muted-foreground">
        This run recorded 0 test results.
      </p>
    );
  }
  return (
    <Accordion type="multiple">
      {run.results.map((result) =>
        result.visibility === "public" ? (
          <PublicResultRow
            key={result.testCaseId}
            result={result}
            highlight={run.isInjectionBaseline && !result.passed}
          />
        ) : (
          <HiddenResultRow key={result.testCaseId} result={result} />
        ),
      )}
    </Accordion>
  );
}

export function ResultsPanel({
  publicCount,
  hiddenCount,
  collapsed,
  onToggleCollapse,
  onRetry,
}: {
  publicCount: number;
  hiddenCount: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onRetry: () => void;
}) {
  const store = useWorkspaceStoreApi();
  const runs = useWorkspaceStore((state) => state.runs);
  const selectedRunId = useWorkspaceStore((state) => state.selectedRunId);
  const isRunning = useWorkspaceStore((state) => state.isRunning);
  const runError = useWorkspaceStore((state) => state.runError);
  const now = useNow();
  const [celebrating, setCelebrating] = useState(false);
  const prevRunId = useRef<string | null>(null);

  const selected = runs.find((run) => run.id === selectedRunId) ?? null;
  const latest = runs[0] ?? null;

  useEffect(() => {
    if (!latest) return;
    if (latest.id !== prevRunId.current) {
      prevRunId.current = latest.id;
      if (latest.passedCount === latest.totalCount && latest.totalCount > 0) {
        sound.celebrate();
        setCelebrating(true);
      } else if (latest.passedCount < latest.totalCount) {
        sound.testsFail();
      }
    }
  }, [latest]);
  const totalTests = publicCount + hiddenCount;
  const tone = selected && !isRunning && !runError ? runTone(selected) : null;

  let summary: string;
  if (isRunning) {
    summary = `Running ${totalTests} tests`;
  } else if (selected && selected.failure) {
    summary = `program failed to run · ${formatDuration(selected.durationMs)}`;
  } else if (selected) {
    summary = formatRunSummary(selected);
  } else {
    summary = `${totalTests} tests · not run`;
  }

  return (
    <section
      aria-label="Test results"
      className="flex h-full min-h-0 flex-col overflow-hidden border-t border-border"
    >
      <header
        style={{ height: RESULTS_HEADER_PX }}
        className={cn(
          "flex shrink-0 items-center gap-2 border-b border-l-2 border-border pr-2 pl-1",
          tone ? TONE_BORDER[tone] : "border-l-transparent",
        )}
      >
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={collapsed ? "Expand results" : "Collapse results"}
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </Button>
        <span className="text-xs font-medium">Results</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {summary}
        </span>
        {selected && !isRunning ? (
          <>
            {selected.isInjectionBaseline ? (
              <Badge variant="secondary" className="shrink-0 font-normal">
                post-injection baseline
              </Badge>
            ) : null}
            <Badge variant="outline" className="shrink-0 font-normal">
              {selected.executor.isolation === "container"
                ? "container isolated"
                : "process isolated"}
            </Badge>
            <span className="hidden shrink-0 font-mono text-xs text-muted-foreground sm:inline">
              {formatRelativeTime(selected.createdAt, now)}
            </span>
          </>
        ) : null}
        {runs.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="ghost" aria-label={`${runs.length} runs, open run history`}>
                <History />
                <span className="font-mono text-xs">{runs.length}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
              <DropdownMenuRadioGroup
                value={selectedRunId ?? ""}
                onValueChange={(value) => store.getState().selectRun(value)}
              >
                {runs.map((run) => (
                  <DropdownMenuRadioItem key={run.id} value={run.id} className="font-mono text-xs">
                    {formatRunOption(run, now)}
                    {run.isInjectionBaseline ? " · post-injection baseline" : ""}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {celebrating ? <CelebrationCanvas onComplete={() => setCelebrating(false)} /> : null}
        {runError ? (
          <RunErrorAlert error={runError} onRetry={onRetry} />
        ) : isRunning ? (
          <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="Running tests">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary"></span>
              </span>
              <span className="font-mono text-xs text-foreground">
                Executing {totalTests} test cases in isolated runtime...
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        ) : !selected ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            No runs yet. Press Ctrl+Enter to run {publicCount} public and {hiddenCount} hidden
            tests.
          </p>
        ) : (
          <>
            {latest && selected.id !== latest.id ? (
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted px-3 py-1.5">
                <span className="font-mono text-xs text-muted-foreground">
                  Viewing run {selected.runNumber} (read-only)
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => store.getState().selectRun(latest.id)}
                >
                  Show latest
                </Button>
              </div>
            ) : null}
            {selected.failure ? <ProgramFailure failure={selected.failure} /> : <RunRows run={selected} />}
          </>
        )}
      </div>
    </section>
  );
}
