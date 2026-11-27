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
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {language}
          </Badge>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {fileName}
          </span>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRunning}
              onClick={onRun}
            >
              {isRunning ? <Loader2 className="animate-spin" /> : executorProblem ? <AlertTriangle className="text-warn-ink" /> : <Play />}
              {isRunning ? `Running ${totalTests} tests` : "Run tests"}
              {isRunning ? null : (
                <span className="font-mono text-xs text-muted-foreground">Ctrl+Enter</span>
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
