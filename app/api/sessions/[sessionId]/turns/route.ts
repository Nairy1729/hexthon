import { NextResponse, type NextRequest } from "next/server";
import { listTurns } from "@/lib/session/queries";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsed = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsed.success) {
    return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  }
  const turns = await listTurns(parsed.data);
  return NextResponse.json({ turns });
}
