import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getPersona } from "@/lib/persona";
import { resolveAudience } from "@/lib/scoring/audience";
import { getScorecardDto, scoreInBackground } from "@/lib/scoring/service";
import { getSessionState } from "@/lib/session/queries";
import { isClosedPhase, sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  audience: z.enum(["candidate", "evaluator"]).optional(),
  retry: z.enum(["1"]).optional(),
});

/**
 * The scorecard state, for polling. `pending` carries no scores. An evaluator
 * or admin gets the evidence as stored; a candidate (or `?audience=candidate`,
 * which the candidate page always sends) gets it with hidden test names and
 * defect details redacted. A closed session with no scorecard row starts
 * scoring; `?retry=1` also restarts a pending or failed one.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const sessionId = parsedId.data;
  const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const state = await getSessionState(sessionId);
  if (!state) return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  if (!isClosedPhase(state.phase)) {
    return NextResponse.json(
      { error: "session_open", phase: state.phase },
      { status: 409 },
    );
  }

  const persona = await getPersona();
  const audience = resolveAudience(persona, query.data.audience);

  const dto = await getScorecardDto(sessionId, audience);
  if (!dto) {
    scoreInBackground(sessionId);
    return NextResponse.json({ status: "pending", scorecard: null, error: null });
  }
  if (dto.status !== "completed" && query.data.retry === "1") {
    scoreInBackground(sessionId, { force: true });
    return NextResponse.json({ status: "pending", scorecard: null, error: null });
  }
  return NextResponse.json({
    status: dto.status,
    scorecard: dto.status === "completed" ? dto : null,
    error: dto.error,
  });
}
