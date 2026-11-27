"use client";

import { AlertCircle, AlertTriangle, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { submitSession } from "@/app/actions/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isRunStale, sha256Hex } from "@/lib/session/code-hash";
import type { DebugStateDto } from "@/lib/session/debug-summary";
import { isLockPhase } from "@/lib/session/locks";
import type { SessionDto } from "@/lib/session/queries";
import { pickBestRun } from "@/lib/session/summary";
import { toClosedReason } from "@/lib/stores/workspace";
import { useWorkspaceStore, useWorkspaceStoreApi } from "./workspace-store";

type SubmitError = { message: string };

/**
 * SessionBar "Submit". Confirms with the best run and a warning when the code
 * has not been run since the last edit, waits for any pending autosave, then
 * calls the `submitSession` Server Action, which redirects on success.
 */
export function SubmitDialog({
  sessionId,
  phase,
  debug,
  open: controlledOpen,
  onOpenChange,
}: {
  sessionId: string;
  phase: SessionDto["phase"];
  debug: DebugStateDto | null;
  /** Lets the phase card and defect banner open the same dialog. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const store = useWorkspaceStoreApi();
  const runs = useWorkspaceStore((state) => state.runs);
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean) => {
    setInnerOpen(next);
    onOpenChange?.(next);
  };
  const debugging = isLockPhase(phase);
  const defectFixed = debug?.debugResolvedAt != null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<SubmitError | null>(null);
  // null: not computed yet (or Web Crypto unavailable).
  const [stale, setStale] = useState<boolean | null>(null);

  const latest = runs[0] ?? null;
  const best = pickBestRun(runs);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStale(null);
    void sha256Hex(store.getState().code).then((hash) => {
      if (!cancelled) setStale(isRunStale(latest?.codeHash ?? null, hash));
    });
    return () => {
      cancelled = true;
    };
  }, [open, latest?.codeHash, store]);

  const submit = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      // Let a save that is already in flight finish before the final save.
      await store.getState().autosaveFlush?.();
      const result = await submitSession(sessionId, store.getState().code);
      // On success the action redirects and this line is not reached.
      if (result && !result.ok) {
        if (result.error === "session_closed") {
          setOpen(false);
          store.getState().markClosed(toClosedReason(result.reason));
          return;
        }
        setError({
          message:
            result.error === "session_not_found"
              ? "This session no longer exists."
              : "The submission was rejected. Reload the page and try again.",
        });
      }
    } catch {
      setError({
        message: "Could not reach the server. Your code is unchanged; retry.",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          Submit
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Submit your solution?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2">
              <span>
                Submitting ends the session. The editor and assistant become
                read-only and you cannot run more tests.
              </span>
              <span className="font-mono text-foreground">
                {debugging && latest
                  ? `Latest run: ${latest.passedCount}/${latest.totalCount} tests passed (run ${latest.runNumber} of ${runs.length})`
                  : best
                    ? `Best run: ${best.passedCount}/${best.totalCount} tests passed (run ${best.runNumber} of ${runs.length})`
                    : "No runs yet: your code has not been tested."}
              </span>
              {debugging ? (
                <span className="font-mono text-foreground">
                  Defect fixed: {defectFixed ? "Yes" : "No"}
                </span>
              ) : null}
              {phase === "tests_passing" ? (
                <span>
                  Submitting now skips the debugging phase; the Debug Test Cases component
                  will score 0.
                </span>
              ) : null}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {debugging && !defectFixed ? (
          <Alert>
            <AlertTriangle className="text-amber-600 dark:text-amber-400" />
            <AlertDescription className="text-amber-700 dark:text-amber-400">
              Debug Test Cases will be scored on your latest run
            </AlertDescription>
          </Alert>
        ) : null}

        {best && stale ? (
          <Alert>
            <AlertTriangle className="text-amber-600 dark:text-amber-400" />
            <AlertDescription className="text-amber-700 dark:text-amber-400">
              Your current code has not been run since your last edit
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Submission failed</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button type="button" disabled={pending} onClick={() => void submit()}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {pending ? "Submitting" : error ? "Retry submit" : "Submit solution"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
