import { NextResponse } from "next/server";
import { getLandingStats, toPublicStats } from "@/lib/landing/stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Live counts for the landing page. 503 when the database cannot be reached. */
export async function GET() {
  const stats = await getLandingStats();
  if (!stats) {
    return NextResponse.json({ error: "Database unreachable: could not read the landing stats." }, { status: 503 });
  }
  return NextResponse.json(toPublicStats(stats));
}
