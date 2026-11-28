"use server";

import { denyUnless, EVALUATOR_OR_ADMIN } from "@/lib/auth/guard";
import { generateCandidateBriefing, type AiBriefing, type BriefingInput } from "@/lib/ai/briefing";
import { briefingLimiter } from "@/lib/rate-limit";
import { loadScoringInput } from "@/lib/scoring/load";
import { scoreSession } from "@/lib/scoring/service";
import { sessionIdParamSchema } from "@/lib/session/schemas";

export type GetBriefingResult =
  | { ok: true; briefing: AiBriefing }
  | { ok: false; error: "forbidden" | "invalid_request" | "session_not_found" | "failed" | "rate_limited" };

export async function getAiBriefing(sessionId: string): Promise<GetBriefingResult> {
  const denied = await denyUnless(EVALUATOR_OR_ADMIN);
  if (denied) return denied;

  const parsed = sessionIdParamSchema.safeParse(sessionId);
  if (!parsed.success) return { ok: false, error: "invalid_request" };

  if (!briefingLimiter.allow(parsed.data)) {
    return { ok: false, error: "rate_limited" };
  }

  try {
    const input = await loadScoringInput(parsed.data);
    if (!input) return { ok: false, error: "session_not_found" };

    const scoreRecord = await scoreSession(parsed.data);
    if (scoreRecord.status !== "completed") {
      return { ok: false, error: "failed" };
    }

    const integrityCounts = (input.integrityEvents ?? []).reduce<Record<string, number>>((acc, event) => {
      acc[event.type] = (acc[event.type] ?? 0) + 1;
      return acc;
    }, {});

    const elapsedMs =
      input.session.submittedAt && input.session.startedAt
        ? new Date(input.session.submittedAt).getTime() - new Date(input.session.startedAt).getTime()
        : input.session.timeUsedSec * 1000;

    let defect: "none" | "fixed" | "unfixed" = "none";
    if (input.injectedTemplate) {
      const fixedRun = input.runs.find(
        (r) => r.phase === "debugging" && !r.isInjectionBaseline && r.passedCount === r.totalCount && r.totalCount > 0,
      );
      defect = fixedRun ? "fixed" : "unfixed";
    }

    const briefingInput: BriefingInput = {
      candidateName: input.session.candidateName,
      challengeTitle: input.challenge.title,
      difficulty: input.challenge.difficulty,
      language: input.session.language,
      totalScore: scoreRecord.total,
      timeUsedMinutes: Math.max(1, Math.round(elapsedMs / 60000)),
      componentScores: {
        promptQuality: scoreRecord.promptQuality,
        promptImprovement: scoreRecord.promptImprovement,
        testCases: scoreRecord.testCases,
        debugTestCases: scoreRecord.debugTestCases,
      },
      tokenEfficiency: {
        used: scoreRecord.tokenEfficiency.used,
        budget: scoreRecord.tokenEfficiency.budget,
        saved: scoreRecord.tokenEfficiency.saved,
        savingsPct: scoreRecord.tokenEfficiency.savingsPct,
      },
      defect,
      integrityAlerts: Object.entries(integrityCounts).map(([type, count]) => ({ type, count })),
      prompts: input.turns.map((p) => ({
        turnIndex: p.turnIndex,
        mode: p.assistantMode ?? "full",
        tokens: p.promptTokens + p.completionTokens,
        text: p.prompt,
      })),
    };

    const briefing = await generateCandidateBriefing(briefingInput);
    return { ok: true, briefing };
  } catch (error) {
    console.error("getAiBriefing error:", error);
    return { ok: false, error: "failed" };
  }
}

