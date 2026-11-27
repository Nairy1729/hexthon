import { NextResponse } from "next/server";
import { EVALUATOR_OR_ADMIN, forbiddenResponse } from "@/lib/auth/guard";
import { parseFilters } from "@/lib/evaluator/filters";
import { getDashboardData } from "@/lib/evaluator/queries";
import { effectiveTotal } from "@/lib/evaluator/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LIMIT = 200;

/** The sessions the command palette can jump to: candidate, challenge, phase and score only. */
export async function GET() {
  const denied = await forbiddenResponse(EVALUATOR_OR_ADMIN);
  if (denied) return denied;
  const { rows } = await getDashboardData(parseFilters({}));
  return NextResponse.json({
    sessions: rows.slice(0, LIMIT).map((row) => ({
      id: row.sessionId,
      candidateName: row.candidateName,
      challengeTitle: row.challengeTitle,
      phase: row.phase,
      total: effectiveTotal(row),
    })),
  });
}
