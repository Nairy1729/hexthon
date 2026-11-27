import { NextResponse, type NextRequest } from "next/server";
import { sessionIdParamSchema } from "@/lib/session/schemas";
import { sessionTokenStats } from "@/lib/tokens/context/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Candidate-safe token stats: budget, use, savings, per-turn raw and sent
 * counts, pace and the budget warnings already shown. Nothing here depends on
 * hidden tests or the injected defect. Grading calls are excluded.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  const stats = await sessionTokenStats(parsed.data);
  if (!stats) return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  return NextResponse.json({ stats });
}
