import type { ExecutionResult } from "@/lib/db/schema";
import { evaluatePrompts, heuristicEvidence, type CriterionKey, type PromptEvaluation } from "./heuristics";
import type {
  Language,
  ScoringChallenge,
  ScoringInput,
  ScoringRun,
  ScoringTemplate,
  ScoringTestCase,
} from "./types";

/**
 * A one-prompt ScoringInput for `pnpm score:prompt`. While debugging there is
 * no real session, so the "current snapshot" is the code the caller supplies
 * and every public test is treated as failing: naming any public test counts.
 */
export function buildSinglePromptInput(options: {
  challenge: ScoringChallenge;
  testCases: ScoringTestCase[];
  language: Language;
  prompt: string;
  phase: "generating" | "debugging";
  snapshotCode?: string;
  template?: ScoringTemplate | null;
}): ScoringInput {
  const at = new Date("2026-01-01T00:00:00Z");
  const turnAt = new Date(at.getTime() + 60_000);
  const debugging = options.phase === "debugging";
  const results: ExecutionResult[] = options.testCases.map((test) => ({
    testCaseId: test.id,
    name: test.name,
    visibility: test.visibility,
    weight: test.weight,
    status: test.visibility === "public" ? "failed" : "passed",
    passed: test.visibility !== "public",
    args: [],
    actual: null,
    expected: null,
    stdout: "",
    stderr: "",
    durationMs: 0,
  }));
  const runs: ScoringRun[] =
    debugging && options.snapshotCode
      ? [
          {
            id: "snapshot",
            runNumber: 1,
            phase: "bug_injected",
            isInjectionBaseline: true,
            status: "completed",
            code: options.snapshotCode,
            results,
            passedCount: results.filter((result) => result.passed).length,
            totalCount: results.length,
            publicPassed: 0,
            hiddenPassed: results.filter((result) => result.visibility === "hidden").length,
            weightedScore: 0,
            durationMs: 0,
            createdAt: at,
          },
        ]
      : [];
  return {
    session: {
      id: "score-prompt",
      candidateName: "Script",
      language: options.language,
      phase: "submitted",
      startedAt: at,
      deadlineAt: null,
      submittedAt: turnAt,
      debugStartedAt: debugging ? at : null,
      debugResolvedAt: null,
      tokenBudget: options.challenge.tokenBudget,
      tokensUsed: 0,
      timeUsedSec: 60,
      preInjectionCode: null,
    },
    challenge: options.challenge,
    testCases: options.testCases,
    turns: [
      {
        id: "turn-0",
        turnIndex: 0,
        phase: options.phase,
        prompt: options.prompt,
        responseText: "",
        promptTokens: 0,
        completionTokens: 0,
        createdAt: turnAt,
      },
    ],
    runs,
    injectedTemplate: debugging ? (options.template ?? null) : null,
    integrityEvents: [],
    ledger: [],
  };
}

export type SinglePromptReport = {
  evaluation: PromptEvaluation;
  evidence: Record<CriterionKey, string>;
};

/** Runs the Prompt Quality heuristic criteria on the one prompt. No I/O. */
export function scoreSinglePrompt(input: ScoringInput): SinglePromptReport {
  const set = evaluatePrompts(input);
  const evaluation = set.prompts[0];
  if (!evaluation) throw new Error("The input has no prompt to score.");
  return { evaluation, evidence: heuristicEvidence(set) };
}
