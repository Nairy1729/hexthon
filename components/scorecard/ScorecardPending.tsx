"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useScorecardStatus, type ScorecardAudience } from "./useScorecardStatus";

/**
 * Shown while the scorecard is being computed. Polls every 2 s; when the
 * scorecard is completed it refreshes the page to render it. After 30 s it
 * says so and offers a retry.
 */
export function ScorecardPending({
  sessionId,
  audience,
}: {
  sessionId: string;
  audience: ScorecardAudience;
}) {
  const router = useRouter();
  const { status, error, requestError, timedOut, retry } = useScorecardStatus({ sessionId, audience });

  useEffect(() => {
    if (status === "completed") router.refresh();
  }, [status, router]);

  if (status === "failed") {
    return (
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>Scoring did not finish</AlertTitle>
        <AlertDescription>
          {audience === "evaluator" && error
            ? error
            : "The scorecard could not be computed for this session."}
        </AlertDescription>
        <AlertAction>
          <Button type="button" size="xs" variant="outline" onClick={retry}>
            Retry scoring
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  if (timedOut || requestError) {
    return (
      <Alert>
        <AlertCircle />
        <AlertTitle>
          {requestError ? "Could not check the scorecard" : "Scoring is taking longer than expected"}
        </AlertTitle>
        <AlertDescription>
          {requestError ?? "The scorecard has been pending for over 30 s. Retry to start scoring again."}
        </AlertDescription>
        <AlertAction>
          <Button type="button" size="xs" variant="outline" onClick={retry}>
            Retry
          </Button>
        </AlertAction>
      </Alert>
    );
  }

  return (
    <div
      className="flex items-center gap-2 border border-border px-3 py-3 text-sm text-muted-foreground"
      role="status"
    >
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      Scoring this session. Checking every 2 s.
    </div>
  );
}