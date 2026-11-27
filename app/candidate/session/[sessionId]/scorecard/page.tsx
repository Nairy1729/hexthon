import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/button";
import { ScorecardContent } from "@/components/scorecard/ScorecardContent";
import { ScorecardPending } from "@/components/scorecard/ScorecardPending";
import { getScorecardRecord, getScorecardView, scoreInBackground } from "@/lib/scoring/service";
import { getSessionState } from "@/lib/session/queries";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";

export const dynamic = "force-dynamic";

/**
 * The candidate's scorecard. Always the redacted view, whatever the persona:
 * no hidden test names, defect details, integrity log, or transcript.
 */
export default async function CandidateScorecardPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) notFound();
  const sessionId = parsed.data;

  const state = await getSessionState(sessionId);
  if (!state) notFound();
  if (!isClosedPhase(state.phase)) redirect(`/candidate/session/${sessionId}`);

  const view = await getScorecardView(sessionId, "candidate");
  if (view) {
    return (
      <main>
        <ScorecardContent view={view} />
        <div className="mx-auto w-full max-w-5xl px-4 pb-6">
          <Button asChild variant="outline" size="sm">
            <Link href="/candidate">Back to challenges</Link>
          </Button>
        </div>
      </main>
    );
  }

  // No completed scorecard yet. A session closed before scoring existed starts here.
  const record = await getScorecardRecord(sessionId);
  if (!record) scoreInBackground(sessionId);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4">
      <EmptyState
        title="Scorecard in progress"
        description="Your session is closed. The scorecard covers Prompt Quality, Prompt Improvement, Test Cases, and Debug Test Cases, with the evidence for each point."
      />
      <ScorecardPending sessionId={sessionId} audience="candidate" />
    </main>
  );
}