import { notFound, redirect } from "next/navigation";
import { ClosedSessionScreen } from "@/components/workspace/ClosedSessionScreen";
import { getSessionWithChallenge } from "@/lib/session/queries";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";

export const dynamic = "force-dynamic";

/** Where Submit lands. A session that is still active goes back to its workspace. */
export default async function SubmittedPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) notFound();

  const data = await getSessionWithChallenge(parsed.data);
  if (!data) notFound();
  if (!isClosedPhase(data.session.phase)) {
    redirect(`/candidate/session/${parsed.data}`);
  }
  return <ClosedSessionScreen session={data.session} challenge={data.challenge} />;
}
