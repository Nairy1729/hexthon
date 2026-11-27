import { inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { sessions } from "@/lib/db/schema";
import { loadScoringInput } from "@/lib/scoring/load";
import { getScorecardRecord } from "@/lib/scoring/service";
import { toExportSession, type ExportSession } from "./session";

/** Loads each session through the same readers scoring uses, in the order of `sessionIds`. Unknown ids are skipped. */
export async function loadExportSessions(sessionIds: string[]): Promise<ExportSession[]> {
  if (sessionIds.length === 0) return [];
  const emailRows = await db
    .select({ id: sessions.id, email: sessions.candidateEmail })
    .from(sessions)
    .where(inArray(sessions.id, sessionIds));
  const emails = new Map(emailRows.map((row) => [row.id, row.email]));

  const out: ExportSession[] = [];
  for (const id of sessionIds) {
    if (!emails.has(id)) continue;
    const [input, record] = await Promise.all([loadScoringInput(id), getScorecardRecord(id)]);
    if (!input) continue;
    const completed = record?.status === "completed" ? record : null;
    out.push(
      toExportSession(input, completed ? completed.breakdown : null, {
        candidateEmail: emails.get(id) ?? "",
        evaluatorNote: completed?.evaluatorNote ?? null,
        overrides: completed?.overrides ?? [],
        totalOverridden: completed?.totalOverridden ?? null,
      }),
    );
  }
  return out;
}
