import { z } from "zod";
import { getModel, resolveProviderName } from "@/lib/ai/providers";
import { generateStructured } from "@/lib/ai/structured";

export const aiBriefingSchema = z.object({
  verdict: z.enum(["STRONG_HIRE", "HIRE", "LEAN_HIRE", "INCONCLUSIVE", "LEAN_NO"]),
  verdictRationale: z.string().describe("1-2 sentences summarizing the core hiring conclusion"),
  recommendedLevel: z.string().describe("e.g. Senior Software Engineer (L5), Staff Software Engineer (L6), etc."),
  promptEngineeringRating: z.enum(["EXCEPTIONAL", "PROFICIENT", "DEVELOPING", "INEFFICIENT"]),
  promptEngineeringAnalysis: z.string().describe("Evaluation of prompt precision, brevity, and context discipline"),
  debuggingAndDefectAnalysis: z.string().describe("Critique of how methodically they isolated edge cases and resolved defects"),
  keyStrengths: z.array(z.string()).min(2).max(4).describe("Top 2-3 strengths exhibited in the session"),
  riskAreas: z.array(z.string()).min(1).max(3).describe("1-3 potential technical or behavioral risks to probe"),
  interviewFollowUps: z.array(z.string()).min(2).max(4).describe("2-4 targeted technical interview questions tailored to their session choices"),
});

export type AiBriefing = z.infer<typeof aiBriefingSchema>;

export type BriefingInput = {
  candidateName: string;
  challengeTitle: string;
  difficulty: string;
  language: string;
  totalScore: number;
  timeUsedMinutes: number;
  componentScores: {
    promptQuality: number;
    promptImprovement: number;
    testCases: number;
    debugTestCases: number;
  };
  tokenEfficiency: {
    used: number;
    budget: number;
    saved: number;
    savingsPct: number;
  };
  defect: "none" | "fixed" | "unfixed";
  integrityAlerts: Array<{ type: string; count: number }>;
  prompts: Array<{ turnIndex: number; mode: string; tokens: number; text: string }>;
};

/** Deterministic fallback when AI provider is mock or model is offline. */
export function buildFallbackBriefing(data: BriefingInput): AiBriefing {
  const isHigh = data.totalScore >= 75;
  const isMid = data.totalScore >= 50;

  const verdict = isHigh ? "STRONG_HIRE" : isMid ? "LEAN_HIRE" : "LEAN_NO";
  const level = isHigh ? "Senior Software Engineer (L5)" : isMid ? "Mid-level Software Engineer (L4)" : "Software Engineer (L3)";

  return {
    verdict,
    verdictRationale: `Candidate achieved a total score of ${data.totalScore}/100 on ${data.challengeTitle} (${data.language}). ${
      data.defect === "fixed" ? "Successfully diagnosed and resolved the injected defect." : "Demonstrated baseline implementation capabilities."
    }`,
    recommendedLevel: level,
    promptEngineeringRating: data.componentScores.promptQuality >= 30 ? "EXCEPTIONAL" : data.componentScores.promptQuality >= 20 ? "PROFICIENT" : "DEVELOPING",
    promptEngineeringAnalysis: `Sent ${data.prompts.length} prompt(s) consuming ${data.tokenEfficiency.used.toLocaleString()} tokens (${data.tokenEfficiency.savingsPct.toFixed(1)}% savings). Prompt quality scored ${data.componentScores.promptQuality}/40.`,
    debuggingAndDefectAnalysis: data.defect === "fixed"
      ? "Demonstrated methodical debugging discipline, identifying the defect boundary condition and passing regression verification."
      : data.defect === "unfixed"
      ? "Struggled to isolate the defect within the allotted time; test coverage remained partial."
      : "Baseline challenge completed without defect injection.",
    keyStrengths: [
      `High-signal implementation with ${data.componentScores.testCases}/20 on primary test suite`,
      `Prudent token economy (${data.tokenEfficiency.savingsPct.toFixed(1)}% saved against baseline)`,
      `${data.language === "python" ? "Idiomatic Python" : "Clean modern JavaScript"} structure and code clarity`,
    ],
    riskAreas: [
      data.componentScores.promptQuality < 25 ? "Relies on verbose prompting without explicit constraints" : "Verify concurrency and system design boundaries in onsite interview",
    ],
    interviewFollowUps: [
      `Walk through how you structured your first prompt for ${data.challengeTitle}. What trade-offs did you consider?`,
      `How would you extend your solution to handle 100x traffic volume or asynchronous workers?`,
      `If you could refactor one component of your final submission, what would you improve?`,
    ],
  };
}

/** Generates an executive candidate briefing via Gemini (or fallback). */
export async function generateCandidateBriefing(
  data: BriefingInput,
  timeoutMs = 15000,
): Promise<AiBriefing> {
  const provider = resolveProviderName();
  if (provider === "mock") {
    return buildFallbackBriefing(data);
  }

  try {
    const { model, provider: resolvedProvider } = getModel({ purpose: "summarize" });

    const systemPrompt = `You are a Principal Engineering Director and Hiring Committee Lead.
Evaluate candidate assessment telemetry and produce an authoritative executive briefing.
Focus on:
1. Did the candidate use AI with high leverage (concise, spec-driven, iterative) or low leverage (bloated prompts, blindly accepting flawed outputs)?
2. How resilient was their debugging and edge-case discipline?
3. Provide laser-focused follow-up interview questions tailored specifically to what they wrote or missed.`;

    const userPrompt = `CANDIDATE ASSESSMENT TELEMETRY:
Candidate: ${data.candidateName}
Challenge: ${data.challengeTitle} (${data.difficulty})
Language: ${data.language}
Time used: ~${data.timeUsedMinutes} min
Total Score: ${data.totalScore}/100
- Prompt Quality: ${data.componentScores.promptQuality}/40
- Prompt Improvement: ${data.componentScores.promptImprovement}/20
- Test Cases: ${data.componentScores.testCases}/20
- Debug / Defect: ${data.componentScores.debugTestCases}/20

Tokens:
- Used: ${data.tokenEfficiency.used} / Budget: ${data.tokenEfficiency.budget}
- Saved: ${data.tokenEfficiency.saved} (${data.tokenEfficiency.savingsPct.toFixed(1)}%)

Defect status: ${data.defect}
Integrity events: ${data.integrityAlerts.map((a) => `${a.type}: ${a.count}`).join(", ") || "None"}

Candidate Prompts (${data.prompts.length} total):
${data.prompts
  .map(
    (p) =>
      `[Turn #${p.turnIndex + 1} (${p.mode} mode, ${p.tokens} tokens)]:\n${p.text.slice(0, 400)}${p.text.length > 400 ? "..." : ""}`,
  )
  .join("\n\n")}

Generate the executive briefing according to the schema.`;

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);

    try {
      const result = await generateStructured({
        model,
        provider: resolvedProvider,
        schema: aiBriefingSchema,
        system: systemPrompt,
        prompt: userPrompt,
        signal: ac.signal,
        maxOutputTokens: 1200,
      });
      return result.object;
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.warn("generateCandidateBriefing failed, falling back to heuristic briefing:", error);
    return buildFallbackBriefing(data);
  }
}
