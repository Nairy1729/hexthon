"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, History, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Timeline, entryLabel } from "@/components/timeline/Timeline";
import {
  countLineChanges,
  hasCode,
  type CodeHistoryEntry,
  type HistoryEntry,
} from "@/lib/session/history";
import { LOCKED_TOOLTIP } from "@/lib/session/locks";
import { useWorkspaceStoreApi } from "./workspace-store";

const DiffViewer = dynamic(
  () => import("./DiffViewer").then((module) => module.DiffViewer),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);

export const historyKey = (sessionId: string) =>
  ["session", sessionId, "history"] as const;

const SIDE_BY_SIDE_MIN_WIDTH = 1100;

async function fetchHistory(sessionId: string): Promise<HistoryEntry[]> {
  const response = await fetch(`/api/sessions/${sessionId}/history`);
  if (!response.ok) {
    throw new Error(`Loading history failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { entries: HistoryEntry[] };
  return data.entries;
}

function useWideViewport(minWidth: number): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${minWidth}px)`);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [minWidth]);
  return wide;
}

/** The "History" button and the revision-history sheet. */
export function HistoryDrawer({
  sessionId,
  language,
  open,
  onOpenChange,
}: {
  sessionId: string;
  language: "python" | "javascript";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => onOpenChange(true)}
      >
        <History />
        History
        <span className="font-mono text-xs text-muted-foreground">Ctrl+H</span>
      </Button>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="gap-0 p-0 data-[side=right]:w-[720px] data-[side=right]:max-w-full data-[side=right]:sm:max-w-[720px]"
        >
          {open ? (
            <HistoryBody
              sessionId={sessionId}
              language={language}
              onClose={() => onOpenChange(false)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function HistoryBody({
  sessionId,
  language,
  onClose,
}: {
  sessionId: string;
  language: "python" | "javascript";
  onClose: () => void;
}) {
  const store = useWorkspaceStoreApi();
  const query = useQuery({
    queryKey: historyKey(sessionId),
    queryFn: () => fetchHistory(sessionId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const entries = useMemo(() => query.data ?? [], [query.data]);
  const codeEntries = useMemo(() => entries.filter(hasCode), [entries]);

  const [compare, setCompare] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [restoring, setRestoring] = useState<CodeHistoryEntry | null>(null);
  const sideBySide = useWideViewport(SIDE_BY_SIDE_MIN_WIDTH);

  const defaultSelection = (list: CodeHistoryEntry[]) =>
    list.slice(0, 2).map((entry) => entry.id);

  // Default: the two most recent entries that carry code.
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !query.data) return;
    initialized.current = true;
    setSelected(defaultSelection(query.data.filter(hasCode)));
  }, [query.data]);

  const pair = useMemo(() => {
    const picked = selected
      .map((id) => codeEntries.find((entry) => entry.id === id))
      .filter((entry): entry is CodeHistoryEntry => entry !== undefined);
    if (picked.length !== 2) return null;
    const [a, b] = picked;
    if (!a || !b) return null;
    // Original is the older entry, whichever was clicked first.
    return new Date(a.at).getTime() <= new Date(b.at).getTime()
      ? { older: a, newer: b }
      : { older: b, newer: a };
  }, [selected, codeEntries]);

  const changes = useMemo(
    () => (pair ? countLineChanges(pair.older.code, pair.newer.code) : null),
    [pair],
  );

  const toggle = (entry: CodeHistoryEntry) => {
    setSelected((current) =>
      current.includes(entry.id)
        ? current.filter((id) => id !== entry.id)
        : [...current, entry.id].slice(-2),
    );
  };

  const [restoreError, setRestoreError] = useState<string | null>(null);

  // The server hands the code back, so a locked revision is refused there too.
  const restore = async (entry: CodeHistoryEntry) => {
    setRestoreError(null);
    setRestoring(null);
    try {
      const response = await fetch(`/api/sessions/${sessionId}/restore`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ entryId: entry.id }),
      });
      if (response.status === 409) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setRestoreError(
          body.error === "locked_revision"
            ? `${LOCKED_TOOLTIP}. ${entryLabel(entry)} cannot be restored.`
            : "The session is closed; nothing can be restored.",
        );
        return;
      }
      if (!response.ok) {
        setRestoreError(`Restore failed with status ${response.status}. Retry.`);
        return;
      }
      const data = (await response.json()) as { code: string };
      store.getState().setCode(data.code);
      onClose();
    } catch {
      setRestoreError("Could not reach the server. Your editor is unchanged; retry.");
    }
  };

  const requestRestore = (entry: CodeHistoryEntry) => {
    if (store.getState().isDirty) setRestoring(entry);
    else void restore(entry);
  };

  return (
    <>
      <SheetHeader className="shrink-0 gap-2 border-b border-border">
        <div className="flex items-center justify-between gap-3 pr-8">
          <div>
            <SheetTitle>History</SheetTitle>
            <SheetDescription>
              <span className="font-mono">{entries.length}</span> entries, newest
              first. Times are since the session started.
            </SheetDescription>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="history-compare"
              size="sm"
              checked={compare}
              onCheckedChange={(on) => {
                setCompare(on);
                setSelected(on ? defaultSelection(codeEntries) : []);
              }}
            />
            <Label htmlFor="history-compare" className="text-sm">
              Compare
            </Label>
          </div>
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {restoreError ? (
          <Alert variant="destructive" className="mb-3">
            <AlertCircle />
            <AlertTitle>Restore refused</AlertTitle>
            <AlertDescription>{restoreError}</AlertDescription>
          </Alert>
        ) : null}
        {query.isPending ? (
          <div className="flex flex-col gap-3" aria-label="Loading history">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : query.isError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>History did not load</AlertTitle>
            <AlertDescription>{query.error.message}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => void query.refetch()}
              >
                Retry
              </Button>
            </AlertAction>
          </Alert>
        ) : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No history yet. Prompts, test runs, and phase changes appear here as
            you work.
          </p>
        ) : (
          <Timeline
            entries={entries}
            selectedIds={selected}
            isSelectable={(entry) => compare && hasCode(entry)}
            onEntryClick={(entry) => {
              if (hasCode(entry)) toggle(entry);
            }}
            renderTrailing={(entry) => (
              <>
                {compare && hasCode(entry) ? (
                  <Checkbox
                    checked={selected.includes(entry.id)}
                    aria-label={`Compare ${entryLabel(entry)}`}
                    onClick={(event) => event.stopPropagation()}
                    onCheckedChange={() => toggle(entry)}
                  />
                ) : null}
                {hasCode(entry) ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={(event) => {
                      event.stopPropagation();
                      requestRestore(entry);
                    }}
                  >
                    <RotateCcw />
                    Restore to editor
                  </Button>
                ) : null}
              </>
            )}
          />
        )}
      </div>

      {compare && query.data ? (
        <div className="flex h-[340px] shrink-0 flex-col border-t border-border">
          {pair && changes ? (
            <>
              <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {entryLabel(pair.older)} → {entryLabel(pair.newer)}
                </span>
                <span className="font-mono text-xs">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    +{changes.added}
                  </span>{" "}
                  <span className="text-red-700 dark:text-red-400">
                    −{changes.removed}
                  </span>{" "}
                  <span className="text-muted-foreground">lines</span>
                </span>
              </div>
              <div className="min-h-0 flex-1">
                <DiffViewer
                  original={pair.older.code}
                  modified={pair.newer.code}
                  language={language}
                  sideBySide={sideBySide}
                />
              </div>
            </>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              {codeEntries.length < 2
                ? `Only ${codeEntries.length} ${codeEntries.length === 1 ? "entry carries" : "entries carry"} code so far. Compare needs 2: send a prompt or run your tests.`
                : `Select 2 entries with code to compare (${selected.length} of 2 selected).`}
            </p>
          )}
        </div>
      ) : null}

      <AlertDialog
        open={restoring !== null}
        onOpenChange={(next) => {
          if (!next) setRestoring(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the editor contents?</AlertDialogTitle>
            <AlertDialogDescription>
              Your editor has changes that are not saved yet. Restoring{" "}
              {restoring ? entryLabel(restoring) : "this revision"} overwrites
              them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my code</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (restoring) void restore(restoring);
              }}
            >
              Restore revision
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
