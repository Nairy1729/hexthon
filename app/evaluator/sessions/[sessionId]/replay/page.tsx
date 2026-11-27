import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ReplayLoader } from "@/components/replay/ReplayLoader";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { getPersona } from "@/lib/persona";
import { buildReplay } from "@/lib/replay/build";
import { loadScoringInput } from "@/lib/scoring/load";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";

export const dynamic = "force-dynamic";

/** Session replay: the workspace reconstructed from stored events. Evaluator and admin only. */
export default async function ReplayPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) notFound();
  const sessionId = parsed.data;
  if ((await getPersona()) === "candidate") redirect(`/candidate/session/${sessionId}/scorecard`);

  const input = await loadScoringInput(sessionId);
  if (!input) notFound();

  const back = (
    <Button asChild variant="outline" size="sm">
      <Link href={`/evaluator/sessions/${sessionId}`}>Back to scorecard</Link>
    </Button>
  );

  if (!isClosedPhase(input.session.phase)) {
    return (
      <main>
        <PageHeader title="Replay" description="Scrub through a closed session." actions={back} />
        <div className="px-4 py-4">
          <EmptyState
            title="Session still open"
            description="A replay is available once the candidate submits or the time runs out."
          />
        </div>
      </main>
    );
  }

  const data = buildReplay(input);
  return (
    <main>
      <PageHeader
        title={`Replay: ${data.candidateName}`}
        description={`${data.challengeTitle}, ${data.language === "python" ? "Python" : "JavaScript"}`}
        actions={back}
      />
      <div className="px-4 py-4">
        {data.events.length === 0 ? (
          <EmptyState title="Nothing recorded" description="This session has no prompts, runs, or phase changes to replay." />
        ) : (
          <ReplayLoader data={data} />
        )}
      </div>
    </main>
  );
}
