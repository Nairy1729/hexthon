import { describe, expect, it } from "vitest";
import { buildFallbackBriefing, generateCandidateBriefing, type BriefingInput } from "./briefing";

const sampleInput: BriefingInput = {
  candidateName: "Priya Natarajan",
  challengeTitle: "Log Status Aggregation",
  difficulty: "medium",
  language: "python",
  totalScore: 88,
  timeUsedMinutes: 24,
  componentScores: {
    promptQuality: 36,
    promptImprovement: 18,
    testCases: 20,
    debugTestCases: 14,
  },
  tokenEfficiency: {
    used: 12400,
    budget: 35000,
    saved: 4200,
    savingsPct: 25.3,
  },
  defect: "fixed",
  integrityAlerts: [],
  prompts: [
    {
      turnIndex: 0,
      mode: "full",
      tokens: 850,
      text: "Implement log aggregator in Python with dictionary counter and status filter.",
    },
  ],
};

describe("briefing", () => {
  it("buildFallbackBriefing creates structured output for strong candidate", () => {
    const briefing = buildFallbackBriefing(sampleInput);
    expect(briefing.verdict).toBe("STRONG_HIRE");
    expect(briefing.recommendedLevel).toContain("Senior");
    expect(briefing.promptEngineeringRating).toBe("EXCEPTIONAL");
    expect(briefing.keyStrengths.length).toBeGreaterThanOrEqual(2);
    expect(briefing.interviewFollowUps.length).toBeGreaterThanOrEqual(2);
  });

  it("buildFallbackBriefing handles lower score", () => {
    const briefing = buildFallbackBriefing({
      ...sampleInput,
      totalScore: 42,
      defect: "unfixed",
      componentScores: {
        promptQuality: 14,
        promptImprovement: 8,
        testCases: 10,
        debugTestCases: 10,
      },
    });
    expect(briefing.verdict).toBe("LEAN_NO");
    expect(briefing.recommendedLevel).toContain("Software Engineer");
    expect(briefing.promptEngineeringRating).toBe("DEVELOPING");
  });

  it("generateCandidateBriefing returns valid briefing structure", async () => {
    const briefing = await generateCandidateBriefing(sampleInput, 5000);
    expect(briefing).toHaveProperty("verdict");
    expect(briefing).toHaveProperty("recommendedLevel");
    expect(briefing).toHaveProperty("verdictRationale");
    expect(Array.isArray(briefing.keyStrengths)).toBe(true);
    expect(Array.isArray(briefing.interviewFollowUps)).toBe(true);
  });
});
