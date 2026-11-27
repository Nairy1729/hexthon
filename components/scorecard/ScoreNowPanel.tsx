"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recomputeScore } from "@/app/actions/scorecard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Evaluator only: a closed session that has no scorecard row yet. */
export function ScoreNowPanel({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setError(null);
    startTransition(async () => {
      const result = await recomputeScore(sessionId);
      if (result.ok) {
        router.refresh();
        return;
      }
      setError(result.error === "scoring_failed" ? result.message : "Scoring was not allowed for this persona.");
    });
  };

  return (
    <div className="flex flex-col gap-3 border border-border px-3 py-3">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Not yet scored</p>
        <p className="text-sm text-muted-foreground">
          This session is closed and has no scorecard. Scoring reads its prompts, runs, and
          integrity events and takes about 1 s with the heuristic grader, up to 20 s with a model.
        </p>
      </div>
      <Button type="button" size="sm" className="w-fit" onClick={run} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {pending ? "Scoring" : "Score now"}
      </Button>
      {error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Scoring failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}