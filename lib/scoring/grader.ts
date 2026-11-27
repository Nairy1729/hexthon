import { generateObject, type LanguageModel } from "ai";
import { z } from "zod";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { getModel, resolveProviderName } from "@/lib/ai/providers";
import { evaluatePrompts, heuristicEvidence } from "./heuristics";
import type { CriterionKey } from "./heuristics";
import { roundHalfUp } from "./text";
import {
  RUBRIC_DIMENSIONS,
  type GraderResult,
  type RubricDimension,
  type ScoringInput,
} from "./types";

export const GRADER_TIMEOUT_MS = 20_000;
export const HEURISTIC_PREFIX = "Heuristic grader: ";

/** The heuristic criterion each rubric dimension falls back to. */
export const FALLBACK_MAPPING: Record<RubricDimension, CriterionKey> = {
  clarity: "specificity",
  completeness: "constraints",
  actionability: "examples",
  contextEfficiency: "conciseness",
};

const dimensionSchema = z
  .object({
    score: z.number().int().min(0).max(5),
    rationale: z.string().min(1).max(500),
  })
  .strict();

/** What the model must return. Strict: unknown keys fail validation. */
export const gradeSchema = z
  .object({
    clarity: dimensionSchema,
    completeness: dimensionSchema,
    actionability: dimensionSchema,
    contextEfficiency: dimensionSchema,
  })
  .strict();
export type GradeObject = z.infer<typeof gradeSchema>;

export const RUBRIC_DEFINITIONS: Record<RubricDimension, string> = {
  clarity:
    "Clarity: the request is unambiguous. 5 = one reading only, names the function and the expected output; 0 = vague or contradictory.",
  completeness:
    "Completeness: the request carries the constraints and edge cases the task needs. 5 = every rule and edge case in the statement that matters is covered; 0 = none.",
  actionability:
    "Actionability: the assistant can act on it directly. 5 = concrete examples, test names, or observed failures to work from; 0 = nothing concrete to act on.",
  contextEfficiency:
    "Context efficiency: no wasted tokens. 5 = short, new information in every turn; 0 = pastes the statement or repeats earlier prompts.",
};

/** Deterministic grader built from the heuristic criteria. Used when no model can be called. */
export function heuristicGrader(input: ScoringInput, reason = "heuristic grading"): GraderResult {
  const evaluation = evaluatePrompts(input);
  const evidence = heuristicEvidence(evaluation);
  const scores = {} as Record<RubricDimension, number>;
  const rationale = {} as Record<RubricDimension, string>;
  for (const dimension of RUBRIC_DIMENSIONS) {
    const key = FALLBACK_MAPPING[dimension];
    scores[dimension] = roundHalfUp(evaluation.averages[key]);
    rationale[dimension] = `${HEURISTIC_PREFIX}${evidence[key]}`;
  }
  return { mode: "heuristic_fallback", scores, rationale, usage: null, fallbackReason: reason };
}

/** Passed-test count after each prompt: the best run between this prompt and the next. */
function passesAfterEachTurn(input: ScoringInput): Array<string> {
  return input.turns.map((turn, index) => {
    const next = input.turns[index + 1];
    const runs = input.runs.filter(
      (run) =>
        !run.isInjectionBaseline &&
        run.createdAt.getTime() >= turn.createdAt.getTime() &&
        (next === undefined || run.createdAt.getTime() < next.createdAt.getTime()),
    );
    if (runs.length === 0) return "no test run followed";
    const best = runs.reduce((top, run) => (run.passedCount >= top.passedCount ? run : top));
    return `best run after it passed ${best.passedCount} of ${best.totalCount} tests`;
  });
}

/** The grading request. Carries the statement, the ordered prompts, and pass counts: no test names or code. */
export function buildGradingRequest(input: ScoringInput): { system: string; prompt: string } {
  const system = [
    "You grade how well a developer prompts an AI coding assistant. You grade the prompts only, not the code.",
    "Score each dimension as an integer from 0 to 5 and justify each in one or two sentences that cite a prompt number or a count.",
    "",
    "Rubric:",
    ...RUBRIC_DIMENSIONS.map((dimension) => `- ${RUBRIC_DEFINITIONS[dimension]}`),
    "",
    `Challenge: ${input.challenge.title} (${input.session.language}).`,
    "Challenge statement:",
    input.challenge.statementMd,
  ].join("\n");

  const passes = passesAfterEachTurn(input);
  const prompt = [
    `The candidate sent ${input.turns.length} prompt${input.turns.length === 1 ? "" : "s"}, in order:`,
    "",
    ...input.turns.map(
      (turn, index) =>
        `Prompt ${index + 1} (${turn.phase} phase; ${passes[index]}):\n${turn.prompt}`,
    ),
  ].join("\n");
  return { system, prompt };
}

export type GenerateGrade = (args: {
  model: LanguageModel;
  system: string;
  prompt: string;
  signal: AbortSignal;
}) => Promise<{ object: GradeObject; inputTokens: number; outputTokens: number }>;

const defaultGenerate: GenerateGrade = async ({ model, system, prompt, signal }) => {
  const result = await generateObject({
    model,
    schema: gradeSchema,
    system,
    prompt,
    temperature: 0,
    abortSignal: signal,
  });
  return {
    object: result.object,
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
  };
};

export type GradeDeps = {
  /** Resolve the provider name. Defaults to the env-based resolution. */
  providerName?: () => string;
  /** Resolve the model; may throw (for example when the API key is missing). */
  resolveModel?: () => { model: LanguageModel; provider: string; modelId: string };
  generate?: GenerateGrade;
  timeoutMs?: number;
};

/**
 * Whether a real model could be called right now: not the mock provider and
 * the key is present. Cheap; used to label a session with no prompts.
 */
function llmAvailable(deps: GradeDeps): boolean {
  try {
    if ((deps.providerName ?? resolveProviderName)() === "mock") return false;
    (deps.resolveModel ?? (() => getModel()))();
    return true;
  } catch {
    return false;
  }
}

/**
 * The LLM half of Prompt Quality. Calls the configured model with a strict
 * schema at temperature 0 and a 20 s limit. MOCK_AI, the mock provider, a
 * missing key, any error, and a timeout all fall back to `heuristicGrader`.
 */
export async function gradePrompts(
  input: ScoringInput,
  deps: GradeDeps = {},
): Promise<GraderResult> {
  if (input.turns.length === 0) {
    // Nothing to grade: no model call, and the label follows availability.
    const result = heuristicGrader(input, "no prompts");
    return llmAvailable(deps) ? { ...result, mode: "llm", fallbackReason: undefined } : result;
  }

  const provider = (deps.providerName ?? resolveProviderName)();
  if (provider === "mock") return heuristicGrader(input, "mock provider");

  let resolved: { model: LanguageModel; provider: string; modelId: string };
  try {
    resolved = (deps.resolveModel ?? (() => getModel()))();
  } catch (error) {
    return heuristicGrader(
      input,
      error instanceof Error ? error.message : "the model is not configured",
    );
  }

  const timeoutMs = deps.timeoutMs ?? GRADER_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`grading exceeded ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    const request = buildGradingRequest(input);
    const graded = await Promise.race([
      (deps.generate ?? defaultGenerate)({
        model: resolved.model,
        system: request.system,
        prompt: request.prompt,
        signal: controller.signal,
      }),
      timeout,
    ]);
    const parsed = gradeSchema.parse(graded.object);
    const count = input.turns.length;
    const scores = {} as Record<RubricDimension, number>;
    const rationale = {} as Record<RubricDimension, string>;
    for (const dimension of RUBRIC_DIMENSIONS) {
      const entry = parsed[dimension];
      scores[dimension] = entry.score;
      rationale[dimension] = `${entry.rationale.trim()} (${entry.score}/5 across ${count} prompt${count === 1 ? "" : "s"})`;
    }
    return {
      mode: "llm",
      scores,
      rationale,
      usage: {
        provider: resolved.provider,
        model: resolved.modelId,
        promptTokens: graded.inputTokens,
        completionTokens: graded.outputTokens,
        costUsd: estimateCostUsd(resolved.modelId, graded.inputTokens, graded.outputTokens),
      },
    };
  } catch (error) {
    return heuristicGrader(
      input,
      error instanceof Error ? error.message : "the grading call failed",
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
