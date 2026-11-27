import { generateObject, type LanguageModel } from "ai";
import { z } from "zod";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { getModel, resolveProviderName } from "@/lib/ai/providers";
import { elideAssistantReply, renderSummary } from "../context/format";
import { countTokens } from "../estimate";
import type { ContextSummary, TurnInput } from "../types";
import { extractiveSummary } from "./extractive";

export const SUMMARY_TIMEOUT_MS = 8_000;
export const SUMMARY_MAX_OUTPUT_TOKENS = 300;

/** What the model must return. Strict: unknown keys fail validation. */
export const summarySchema = z
  .object({
    goal: z.string().min(1).max(200),
    decisions: z.array(z.string().min(1).max(200)).max(8),
    openFailures: z.array(z.string().min(1).max(120)).max(6),
    constraints: z.array(z.string().min(1).max(80)).max(8),
  })
  .strict();
export type SummaryObject = z.infer<typeof summarySchema>;

export type SummaryUsage = {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
};

export type GeneratedSummary = {
  summary: ContextSummary;
  /** Null for an extractive summary: no model was called, nothing to record. */
  usage: SummaryUsage | null;
  fallbackReason?: string;
};

export type GenerateSummaryObject = (args: {
  model: LanguageModel;
  system: string;
  prompt: string;
  signal: AbortSignal;
}) => Promise<{ object: SummaryObject; inputTokens: number; outputTokens: number }>;

const defaultGenerate: GenerateSummaryObject = async ({ model, system, prompt, signal }) => {
  const result = await generateObject({
    model,
    schema: summarySchema,
    system,
    prompt,
    temperature: 0,
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
    abortSignal: signal,
  });
  return {
    object: result.object,
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
  };
};

export type SummaryDeps = {
  providerName?: () => string;
  resolveModel?: () => { model: LanguageModel; provider: string; modelId: string };
  generate?: GenerateSummaryObject;
  timeoutMs?: number;
  now?: () => Date;
};

const SYSTEM =
  "You compress the earlier part of a coding-assistant conversation into a short structured summary. Use only facts present in the turns. Keep every field terse. Do not invent tests or code.";

export function buildSummaryRequest(turns: TurnInput[], upToPosition: number): string {
  const older = turns.slice(0, upToPosition + 1);
  return older
    .map((turn) => {
      const pass =
        turn.passedCount !== undefined && turn.totalCount !== undefined
          ? `Run after this turn: ${turn.passedCount}/${turn.totalCount} passed.`
          : "No run after this turn.";
      const failing =
        turn.failingPublic && turn.failingPublic.length > 0
          ? ` Failing public tests: ${turn.failingPublic.join(", ")}.`
          : "";
      return `Turn ${turn.turnIndex}\nCandidate: ${turn.prompt}\nAssistant: ${elideAssistantReply(turn.responseText)}\n${pass}${failing}`;
    })
    .join("\n\n");
}

/**
 * The summary of turns 0..`upToPosition`. Calls the model at temperature 0
 * with a strict schema, 300 output tokens and an 8 s limit. Mock mode, a
 * missing key, an error, a timeout, or a result no shorter than the turns it
 * replaces all fall back to the extractive summary.
 */
export async function generateSummary(
  turns: TurnInput[],
  upToPosition: number,
  deps: SummaryDeps = {},
): Promise<GeneratedSummary> {
  const now = (deps.now ?? (() => new Date()))();
  const extractive = (reason: string): GeneratedSummary => ({
    summary: extractiveSummary(turns, upToPosition, now),
    usage: null,
    fallbackReason: reason,
  });

  if ((deps.providerName ?? resolveProviderName)() === "mock") return extractive("mock provider");

  let resolved: { model: LanguageModel; provider: string; modelId: string };
  try {
    resolved = (deps.resolveModel ?? (() => getModel()))();
  } catch (error) {
    return extractive(error instanceof Error ? error.message : "the model is not configured");
  }

  const timeoutMs = deps.timeoutMs ?? SUMMARY_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`summary exceeded ${timeoutMs} ms`));
      controller.abort();
    }, timeoutMs);
  });
  try {
    const result = await Promise.race([
      (deps.generate ?? defaultGenerate)({
        model: resolved.model,
        system: SYSTEM,
        prompt: buildSummaryRequest(turns, upToPosition),
        signal: controller.signal,
      }),
      timeout,
    ]);
    const parsed = summarySchema.parse(result.object);
    const older = turns.slice(0, upToPosition + 1);
    const summary: ContextSummary = {
      upToTurnIndex: older[older.length - 1]?.turnIndex ?? 0,
      goal: parsed.goal.trim(),
      decisions: parsed.decisions.map((item) => item.trim()),
      openFailures: parsed.openFailures.map((item) => item.trim()),
      constraints: parsed.constraints.map((item) => item.trim()),
      tokens: 0,
      generatedAt: now.toISOString(),
      source: "llm",
    };
    summary.tokens = countTokens(renderSummary(summary));
    return {
      summary,
      usage: {
        provider: resolved.provider,
        model: resolved.modelId,
        promptTokens: result.inputTokens,
        completionTokens: result.outputTokens,
        costUsd: estimateCostUsd(resolved.modelId, result.inputTokens, result.outputTokens),
      },
    };
  } catch (error) {
    return extractive(error instanceof Error ? error.message : "the summary call failed");
  } finally {
    if (timer) clearTimeout(timer);
  }
}
