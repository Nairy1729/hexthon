import { notFound } from "next/navigation";
import { ClosedSessionScreen } from "@/components/workspace/ClosedSessionScreen";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { getPersona } from "@/lib/persona";
import { getSessionWithChallenge } from "@/lib/session/queries";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";
import { expireIfDue } from "@/lib/session/submit";
import { parseTechniqueEnv } from "@/lib/tokens/flags";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) notFound();

  let data = await getSessionWithChallenge(parsed.data);
  if (!data) notFound();

  // A past deadline closes the session on load, before any workspace renders.
  const { deadlineAt, phase } = data.session;
  if (!isClosedPhase(phase) && deadlineAt && new Date(deadlineAt).getTime() <= Date.now()) {
    await expireIfDue(parsed.data);
    data = await getSessionWithChallenge(parsed.data);
    if (!data) notFound();
  }
  const { session, challenge, publicTests, hiddenTestCount, debug } = data;

  if (isClosedPhase(session.phase)) {
    return <ClosedSessionScreen session={session} challenge={challenge} />;
  }

  const persona = await getPersona();

  return (
    <main>
      <WorkspaceShell
        session={session}
        challenge={challenge}
        publicTests={publicTests}
        hiddenTestCount={hiddenTestCount}
        debug={debug}
        isAdmin={persona === "admin"}
        techniqueDefaults={parseTechniqueEnv(process.env.TOKEN_TECHNIQUES)}
      />
    </main>
  );
}
