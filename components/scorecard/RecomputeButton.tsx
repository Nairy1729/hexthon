"use client";

import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recomputeScore } from "@/app/actions/scorecard";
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

/** Evaluator only. Recomputing replaces the stored score, so it asks first. */
export function RecomputeButton({ sessionId, version }: { sessionId: string; version: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setError(null);
    startTransition(async () => {
      const result = await recomputeScore(sessionId);
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      setOpen(false);
      setError(
        result.error === "scoring_failed"
          ? result.message
          : result.error === "forbidden"
            ? "Only an evaluator or admin can recompute a score."
            : "The session id is not valid.",
      );
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <AlertDialog open={open} onOpenChange={(next) => (!pending ? setOpen(next) : undefined)}>
        <AlertDialogTrigger asChild>
          <Button type="button" size="sm" variant="outline" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Recompute score
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recompute this score?</AlertDialogTitle>
            <AlertDialogDescription>
              The stored score (version {version}) is replaced by one computed now from the
              challenge&apos;s current rubric weights. Version {version} is not kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep version {version}</AlertDialogCancel>
            <Button type="button" onClick={run} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Recompute
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Recompute failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}