import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { ModeBadge } from "@/components/kit/ModeBadge";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatInt } from "@/lib/session/display";
import { runTone, type CodeHistoryEntry, type HistoryEntry } from "@/lib/session/history";
import { LOCKED_TOOLTIP } from "@/lib/session/locks";
import { formatDurationSec } from "@/lib/session/summary";
import { cn } from "@/lib/utils";

export function entryLabel(entry: CodeHistoryEntry): string {
  return entry.kind === "prompt" ? `Prompt ${entry.turnIndex + 1}` : `Run ${entry.runNumber}`;
}

function dotClass(entry: HistoryEntry): string {
  if (entry.kind === "prompt") return "bg-info";
  if (entry.kind === "phase") {
    return entry.phase === "bug_injected" ? "bg-warn" : "bg-muted-foreground";
  }
  const tone = runTone(entry);
  return tone === "pass" ? "bg-pass" : tone === "partial" ? "bg-warn" : "bg-fail";
}

function runSummary(entry: Extract<HistoryEntry, { kind: "run" }>): string {
  const result =
    entry.status === "completed" || entry.totalCount > 0
      ? `${entry.passedCount}/${entry.totalCount}`
      : entry.status.replace("_", " ");
  return `Run ${entry.runNumber} · ${result} · ${formatInt(entry.durationMs)} ms`;
}

function EntryBody({ entry }: { entry: HistoryEntry }) {
  if (entry.kind === "prompt") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm">{entry.preview}</p>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">~{formatInt(entry.tokens)} tok</span>
          {entry.code ? <Badge variant="outline">Code</Badge> : null}
          <ModeBadge mode={entry.assistantMode} />
        </div>
      </div>
    );
  }
  if (entry.kind === "run") {
    return (
      <div className="flex items-center gap-2">
        <p className="font-mono text-sm">{runSummary(entry)}</p>
        {entry.isBaseline ? <Badge variant="secondary">post-injection baseline</Badge> : null}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <p className="font-mono text-sm">Phase: {entry.phase}</p>
      {entry.phase === "bug_injected" ? (
        <Badge variant="outline" className="border-warn text-warn-ink">
          Defect injected
        </Badge>
      ) : null}
    </div>
  );
}

/**
 * The session timeline: prompts, finished runs, and phase changes, in the
 * order given (newest first from `buildHistory`). The point where the defect
 * was injected is marked. Interaction is optional, so the same list serves the
 * revision-history drawer and the read-only scorecard.
 */
export function Timeline({
  entries,
  selectedIds,
  isSelectable,
  onEntryClick,
  renderTrailing,
}: {
  entries: HistoryEntry[];
  selectedIds?: string[];
  isSelectable?: (entry: HistoryEntry) => boolean;
  onEntryClick?: (entry: HistoryEntry) => void;
  renderTrailing?: (entry: HistoryEntry) => ReactNode;
}) {
  return (
    <ol className="relative ml-1 border-l border-border">
      {entries.map((entry) => {
        const selectable = isSelectable?.(entry) ?? false;
        const isSelected = selectedIds?.includes(entry.id) ?? false;
        const locked = entry.kind !== "phase" && entry.locked;
        return (
          <li
            key={entry.id}
            className={cn(
              "relative -ml-px border-l border-transparent py-2 pr-2 pl-4",
              isSelected && "bg-accent",
              selectable && "cursor-pointer hover:bg-accent/60",
            )}
            onClick={selectable && onEntryClick ? () => onEntryClick(entry) : undefined}
          >
            <span
              className={cn("absolute top-3.5 -left-[4.5px] size-2 rounded-sm", dotClass(entry))}
              aria-hidden="true"
            />
            <div className="flex items-start gap-3">
              <span className="w-12 shrink-0 pt-0.5 font-mono text-xs text-muted-foreground">
                {formatDurationSec(entry.offsetSec)}
              </span>
              <div className="min-w-0 flex-1">
                <EntryBody entry={entry} />
              </div>
              {locked ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} role="img" className="shrink-0 pt-0.5" aria-label={LOCKED_TOOLTIP}>
                      <Lock className="size-4 text-muted-foreground" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{LOCKED_TOOLTIP}</TooltipContent>
                </Tooltip>
              ) : null}
              {renderTrailing?.(entry)}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
