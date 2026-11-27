import { NextResponse, type NextRequest } from "next/server";
import { describeExecutor } from "@/lib/execution";
import { listCandidateRuns } from "@/lib/execution/runs";
import { getSessionState } from "@/lib/session/queries";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Previous runs, newest first (max 20), sanitized for the candidate. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const session = await getSessionState(parsedId.data);
  if (!session) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const { runs, total } = await listCandidateRuns(session.id, describeExecutor());
  return NextResponse.json({ runs, total });
}
