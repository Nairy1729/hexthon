import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { ScoreNowPanel } from "@/components/scorecard/ScoreNowPanel";
import { ScorecardContent } from "@/components/scorecard/ScorecardContent";
import { ScorecardPending } from "@/components/scorecard/ScorecardPending";
import { getPersona } from "@/lib/persona";
import { getShareState } from "@/lib/share/service";
import { getScorecardRecord, getScorecardView } from "@/lib/scoring/service";
import { getSessionState } from "@/lib/session/queries";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";

export const dynamic = "force-dynamic";

/** The evaluator's scorecard: the candidate's view plus the defect, hidden tests, integrity log, and transcript. */
export default async function EvaluatorScorecardPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) notFound();
  const sessionId = parsed.data;

  // The candidate persona never sees evaluator data, even by typing the URL.
  if ((await getPersona()) === "candidate") {
    redirect(`/candidate/session/${sessionId}/scorecard`);
  }

  const state = await getSessionState(sessionId);
  if (!state) notFound();

  if (!isClosedPhase(state.phase)) {
    return (
      <main>
        <PageHeader
          title="Scorecard"
          description="Explainable scores and token analytics for this session."
        />
        <div className="flex flex-col gap-4 px-4 py-4">
          <p className="font-mono text-xs text-muted-foreground">Session {sessionId}</p>
          <EmptyState
            title="Session still open"
            description={`This session is in the ${state.phase.replace("_", " ")} phase. It is scored automatically when the candidate submits or the time runs out.`}
          />
        </div>
      </main>
    );
  }

  const view = await getScorecardView(sessionId, "evaluator");
  if (view) {
    return (
      <main>
        <ScorecardContent view={view} share={await getShareState(sessionId)} />
      </main>
    );
  }

  const record = await getScorecardRecord(sessionId);
  return (
    <main>
      <PageHeader
        title="Scorecard"
        description="Explainable scores and token analytics for this session."
      />
      <div className="flex flex-col gap-4 px-4 py-4">
        <p className="font-mono text-xs text-muted-foreground">Session {sessionId}</p>
        {record ? (
          <ScorecardPending sessionId={sessionId} audience="evaluator" />
        ) : (
          <ScoreNowPanel sessionId={sessionId} />
        )}
      </div>
    </main>
  );
}