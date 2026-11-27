import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getRestorableCode } from "@/lib/session/debug";
import { guardActiveSession } from "@/lib/session/http";
import { LockedRevisionError } from "@/lib/session/locks";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const restoreBodySchema = z.object({
  /** A history entry id: `prompt:<uuid>` or `run:<uuid>`. */
  entryId: z.string().min(1).max(80),
});

/**
 * Returns the code of one history entry, so the client can restore it. While
 * a defect is injected (bug_injected, debugging), an entry from before the
 * injection answers 409 `locked_revision`. The check is on the server, so a
 * crafted request gets the same answer as the drawer.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const guard = await guardActiveSession(parsedId.data);
  if (!guard.ok) return guard.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_request", message: "Body must be JSON." },
      { status: 400 },
    );
  }
  const body = restoreBodySchema.safeParse(rawBody);
  if (!body.success) {
    return NextResponse.json(
      { error: "invalid_request", message: "Send { entryId } as a string." },
      { status: 400 },
    );
  }

  try {
    const restorable = await getRestorableCode(parsedId.data, body.data.entryId);
    if (!restorable) {
      return NextResponse.json({ error: "revision_not_found" }, { status: 404 });
    }
    return NextResponse.json({ code: restorable.code });
  } catch (error) {
    if (error instanceof LockedRevisionError) {
      return NextResponse.json(
        {
          error: "locked_revision",
          message: "This revision is locked during the debugging phase.",
        },
        { status: 409 },
      );
    }
    throw error;
  }
}