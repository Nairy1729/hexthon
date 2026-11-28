import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { executionRuns, testCases } from "@/lib/db/schema";
import type { GateChallenge } from "./gate";

/**
 * Server-only. Builds the gate's view of the challenge: entry names, public
 * test names, and, while debugging, the failing test names of the latest run.
 * None of this is sent to the client or the model.
 */
export async function loadGateChallenge(input: {
  sessionId: string;
  challenge: {
    id: string;
    slug: string;
    title: string;
    statementMd: string;
    functionSignature: { python: string; javascript: string };
  };
  language: "python" | "javascript";
  debugging: boolean;
  currentCode: string;
}): Promise<GateChallenge> {
  const { challenge, language } = input;
  const other = language === "python" ? "javascript" : "python";
  const publicRows = await db
    .select({ name: testCases.name })
    .from(testCases)
    .where(and(eq(testCases.challengeId, challenge.id), eq(testCases.visibility, "public")))
    .orderBy(asc(testCases.orderIndex));

  let failingTestNames: string[] = [];
  if (input.debugging) {
    const [latest] = await db
      .select({ results: executionRuns.results })
      .from(executionRuns)
      .where(eq(executionRuns.sessionId, input.sessionId))
      .orderBy(desc(executionRuns.createdAt))
      .limit(1);
    failingTestNames = (latest?.results ?? [])
      .filter((result) => !result.passed)
      .map((result) => result.name);
  }

  return {
    slug: challenge.slug,
    debugging: input.debugging,
    title: challenge.title,
    statement: challenge.statementMd,
    functionNames: [challenge.functionSignature[language], challenge.functionSignature[other]],
    publicTestNames: publicRows.map((row) => row.name),
    failingTestNames,
    currentCode: input.currentCode,
    language,
  };
}
