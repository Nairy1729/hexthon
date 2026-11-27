import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getPersona } from "@/lib/persona";
import { SessionNotFound } from "@/lib/session/engine";
import { SessionNotClosed, getScorecardDto, scoreSession } from "@/lib/scoring/service";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Grading allows 20 s, then the scorecard is written.
export const maxDuration = 60;

const bodySchema = z.object({ force: z.boolean().default(false) });

/**
 * Scores a closed session now. Evaluator and admin only. Without `force` a
 * completed scorecard is returned as is; with it the score is recomputed and
 * its version goes up by one.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const persona = await getPersona();
  if (persona === "candidate") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const rawBody: unknown = await request.json().catch(() => ({}));
  const body = bodySchema.safeParse(rawBody ?? {});
  if (!body.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const record = await scoreSession(parsedId.data, { force: body.data.force });
    const scorecard = await getScorecardDto(parsedId.data, "evaluator");
    return NextResponse.json({
      status: record.status,
      scorecard: record.status === "completed" ? scorecard : null,
      error: record.error,
    });
  } catch (error) {
    if (error instanceof SessionNotFound) {
      return NextResponse.json({ error: "session_not_found" }, { status: 404 });
    }
    if (error instanceof SessionNotClosed) {
      return NextResponse.json({ error: "session_open" }, { status: 409 });
    }
    throw error;
  }
}
