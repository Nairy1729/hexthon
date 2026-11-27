import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { EVALUATOR_OR_ADMIN, forbiddenResponse } from "@/lib/auth/guard";
import { buildWorkbook, exportFilename } from "@/lib/export/excel";
import { parseFilters } from "@/lib/evaluator/filters";
import { listSessionIds } from "@/lib/evaluator/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_SESSIONS = 500;
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const idsSchema = z.array(z.string().uuid()).min(1).max(MAX_SESSIONS);

/**
 * `?ids=a,b,c` exports those sessions; otherwise the dashboard filter query
 * (challenge, language, phase, scored, from, to, q) selects them.
 * Evaluator and admin only. The workbook includes hidden test names.
 */
export async function GET(request: NextRequest) {
  const denied = await forbiddenResponse(EVALUATOR_OR_ADMIN);
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  let ids: string[];
  if (params.has("ids")) {
    const parsed = idsSchema.safeParse(
      (params.get("ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean),
    );
    if (!parsed.success) {
      return NextResponse.json({ error: "invalid_ids", message: `Pass 1 to ${MAX_SESSIONS} session ids, comma separated.` }, { status: 400 });
    }
    ids = parsed.data;
  } else {
    ids = (await listSessionIds(parseFilters(params))).slice(0, MAX_SESSIONS);
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "no_sessions", message: "0 sessions match these filters." }, { status: 404 });
  }

  const workbook = await buildWorkbook(ids);
  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": XLSX_TYPE,
      "Content-Disposition": `attachment; filename="${exportFilename()}"`,
      "Cache-Control": "no-store",
    },
  });
}
