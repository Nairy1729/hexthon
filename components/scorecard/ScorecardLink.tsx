"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useScorecardStatus } from "./useScorecardStatus";

/** On the closed-session page: scoring progress, then a "View scorecard" button. */
export function ScorecardLink({ sessionId }: { sessionId: string }) {
  const { status, requestError, timedOut, retry } = useScorecardStatus({
    sessionId,
    audience: "candidate",
  });

  if (status === "completed") {
    return (
      <Button asChild size="sm" className="w-fit">
        <Link href={`/candidate/session/${sessionId}/scorecard`}>View scorecard</Link>
      </Button>
    );
  }

  if (status === "failed" || timedOut || requestError) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <AlertCircle className="size-4" aria-hidden="true" />
        <span>
          {status === "failed"
            ? "Scoring did not finish."
            : requestError ?? "Scoring is taking longer than expected."}
        </span>
        <Button type="button" size="xs" variant="outline" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      Scoring your session. The scorecard appears here when it is ready.
    </p>
  );
}