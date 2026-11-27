import { NextResponse, type NextRequest } from "next/server";
import { getSessionHistory } from "@/lib/session/queries";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The revision history, newest first: prompts, finished runs with the code
 * that was run, and phase changes. Read-only, so it also works once the
 * session is closed. It carries counts and the candidate's own code only:
 * no test names, inputs, or expected values.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const entries = await getSessionHistory(parsed.data);
  if (!entries) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  return NextResponse.json({ entries });
}
