import { NextResponse, type NextRequest } from "next/server";
import { executeRun } from "@/lib/execution/execute";
import { guardActiveSession } from "@/lib/session/http";
import { runLimiter } from "@/lib/rate-limit";
import {
  MAX_RUN_CODE_BYTES,
  runBodySchema,
  sessionIdParamSchema,
} from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Generous cap on the raw body so a huge payload is refused before parsing. */
const MAX_BODY_CHARS = 8 * MAX_RUN_CODE_BYTES;

function errorResponse(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
) {
  return NextResponse.json({ error, ...extra }, { status });
}

/** Runs the code against every test. The run itself is `executeRun` in `lib/execution/execute.ts`. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) return errorResponse(404, "session_not_found");
  const sessionId = parsedId.data;

  const guard = await guardActiveSession(sessionId);
  if (!guard.ok) return guard.response;
  if (!runLimiter.allow(sessionId)) {
    return errorResponse(429, "rate_limited", { retryAfterMs: 2000 });
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return errorResponse(400, "invalid_request", { message: "Body must be JSON." });
  }
  if (rawText.length > MAX_BODY_CHARS) {
    return errorResponse(413, "code_too_large", { maxBytes: MAX_RUN_CODE_BYTES });
  }
  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return errorResponse(400, "invalid_request", { message: "Body must be JSON." });
  }
  const body = runBodySchema.safeParse(rawBody);
  if (!body.success) {
    return errorResponse(400, "invalid_request", {
      message: "Send { code } as a string.",
    });
  }
  const { code } = body.data;
  const bytes = Buffer.byteLength(code, "utf8");
  if (bytes > MAX_RUN_CODE_BYTES) {
    return errorResponse(413, "code_too_large", {
      bytes,
      maxBytes: MAX_RUN_CODE_BYTES,
    });
  }

  const outcome = await executeRun({ sessionId, session: guard.session, code });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, outcome.extra);
  return NextResponse.json({ run: outcome.run, phase: outcome.phase, debug: outcome.debug });
}
