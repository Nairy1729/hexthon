import { notFound } from "next/navigation";
import {
  getSessionSummary,
  type ChallengeDto,
  type SessionDto,
} from "@/lib/session/queries";
import { ClosedSessionView } from "./ClosedSessionView";
import { SessionBar } from "./SessionBar";
import { WorkspaceStoreProvider } from "./workspace-store";

/** Session bar plus the closed-session view, for a submitted or expired session. */
export async function ClosedSessionScreen({
  session,
  challenge,
}: {
  session: SessionDto;
  challenge: ChallengeDto;
}) {
  const summary = await getSessionSummary(session.id);
  if (!summary) notFound();
  const phase = session.phase === "submitted" ? "submitted" : "expired";

  return (
    <main>
      <WorkspaceStoreProvider
        init={{ code: session.currentCode, tokensUsed: session.tokensUsed }}
      >
        <SessionBar
          title={challenge.title}
          difficulty={challenge.difficulty}
          phase={session.phase}
          deadlineAt={session.deadlineAt}
          tokenBudget={session.tokenBudget}
          interactive={false}
        />
      </WorkspaceStoreProvider>
      <ClosedSessionView
        sessionId={session.id}
        phase={phase}
        candidateName={session.candidateName}
        language={session.language}
        code={session.currentCode}
        summary={summary}
      />
    </main>
  );
}
