"use client";

import { AlertTriangle, Loader2, Play } from "lucide-react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useExecutorProblem } from "@/lib/health/useExecutorProblem";
import type { DebugStateDto } from "@/lib/session/debug-summary";
import type { SessionDto } from "@/lib/session/queries";
import { DefectBanner } from "./DefectBanner";
import { PhaseCard } from "./PhaseCard";
import { RESULTS_HEADER_PX, ResultsPanel } from "./ResultsPanel";
import { useInjectBug } from "./useInjectBug";
import { useWorkspaceStore, useWorkspaceStoreApi } from "./workspace-store";

const MonacoEditor = dynamic(
  () => import("./MonacoEditor").then((module) => module.MonacoEditor),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);

export function EditorPanel({
  sessionId,
  language,
  phase,
  debug,
  publicCount,
  hiddenCount,
  onPaste,
  onRun,
  onOpenHistory,
  onOpenSubmit,
}: {
  sessionId: string;
  language: "python" | "javascript";
  phase: SessionDto["phase"];
  debug: DebugStateDto | null;
  publicCount: number;
  hiddenCount: number;
  onPaste: (chars: number) => void;
  onRun: () => void;
  onOpenHistory: () => void;
  /** Opens the submit dialog. */
  onOpenSubmit: () => void;
}) {
  const store = useWorkspaceStoreApi();
  const injectBug = useInjectBug(sessionId);
  const code = useWorkspaceStore((state) => state.code);
  const isRunning = useWorkspaceStore((state) => state.isRunning);
  const { resolvedTheme } = useTheme();
  const fileName = language === "python" ? "solution.py" : "solution.js";
  const totalTests = publicCount + hiddenCount;
  const executorProblem = useExecutorProblem();

  const resultsRef = useRef<PanelImperativeHandle | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  // Show the outcome of a run even if the panel was collapsed.
  useEffect(() => {
    if (isRunning && resultsRef.current?.isCollapsed()) resultsRef.current.expand();
  }, [isRunning]);

  const toggleCollapse = () => {
    const panel = resultsRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) panel.expand();
    else panel.collapse();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-muted/20 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="mr-1 flex items-center gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-rose-500/80" />
            <span className="size-2.5 rounded-full bg-amber-500/80" />
            <span className="size-2.5 rounded-full bg-emerald-500/80" />
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs shadow-2xs">
            <span className="size-1.5 rounded-full bg-primary" />
            <span className="font-mono font-medium text-foreground">{fileName}</span>
            <Badge variant="outline" className="ml-1 px-1 py-0 text-[10px] font-mono capitalize">
              {language}
            </Badge>
          </div>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              className="gap-2 gradient-accent font-medium text-primary-foreground shadow-xs transition-all hover:scale-[1.02] hover:shadow-md active:scale-95"
              disabled={isRunning}
              onClick={onRun}
            >
              {isRunning ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : executorProblem ? (
                <AlertTriangle className="size-3.5 text-warn-ink" />
              ) : (
                <Play className="size-3.5 fill-current" />
              )}
              {isRunning ? `Running ${totalTests} tests` : "Run tests"}
              {isRunning ? null : (
                <span className="font-mono text-[10px] opacity-80 border-l border-white/25 pl-1.5">Ctrl+Enter</span>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {executorProblem
              ? `${executorProblem}. Runs may fail until the executor is back.`
              : `Run all ${totalTests} tests (Ctrl+Enter)`}
          </TooltipContent>
        </Tooltip>
      </div>
      {phase === "tests_passing" ? (
        <PhaseCard
          testCount={totalTests}
          injecting={injectBug.injecting}
          error={injectBug.error?.message ?? null}
          onContinue={() => void injectBug.inject()}
          onSubmitWithoutDebugging={onOpenSubmit}
        />
      ) : null}
      {(phase === "bug_injected" || phase === "debugging") && debug ? (
        <DefectBanner
          debug={debug}
          debugging={phase === "debugging"}
          onSubmit={onOpenSubmit}
        />
      ) : null}
      <div className="min-h-0 flex-1">
        <ResizablePanelGroup orientation="vertical" className="h-full">
          <ResizablePanel defaultSize="65" minSize="25">
            <MonacoEditor
              value={code}
              language={language}
              dark={resolvedTheme === "dark"}
              onChange={(next) => store.getState().setCode(next)}
              onPaste={onPaste}
              onRun={onRun}
              onOpenHistory={onOpenHistory}
            />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel
            defaultSize="35"
            minSize="15"
            collapsible
            collapsedSize={RESULTS_HEADER_PX}
            panelRef={resultsRef}
            onResize={(size) => setCollapsed(size.inPixels <= RESULTS_HEADER_PX + 1)}
          >
            <ResultsPanel
              publicCount={publicCount}
              hiddenCount={hiddenCount}
              collapsed={collapsed}
              onToggleCollapse={toggleCollapse}
              onRetry={onRun}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
}
