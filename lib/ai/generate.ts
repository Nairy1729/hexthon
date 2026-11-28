import { streamText } from "ai";
import { loadMockFixture } from "@/lib/ai/fixture";
import { extractCode } from "@/lib/ai/extract";
import { estimateCostUsd } from "@/lib/ai/pricing";
import { toStreamTextInput } from "@/lib/ai/prompts";
import { db } from "@/lib/db";
import { integrityEvents } from "@/lib/db/schema";
import { sessionUsesMock } from "./fallback";
import { classifyPrompt, redactClarifyFences, type AssistantMode } from "./gate";
import { loadGateChallenge } from "./gate-load";
import { buildSystemPromptForMode } from "./system-prompts";
import {
  getModel,
  ProviderConfigError,
  resolveProviderName,
  type ResolvedModel,
} from "@/lib/ai/providers";
import { persistTurn } from "@/lib/ai/turns";
import type { Persona } from "@/lib/persona";
import { getDebugMockSource } from "@/lib/session/debug";
import { startDebuggingIfNeeded, type EngineSession } from "@/lib/session/engine";
import { getGenerationContext } from "@/lib/session/queries";
import type { GenerateBody } from "@/lib/session/schemas";
import { buildContext } from "@/lib/tokens/context/build";
import { loadContextInputs } from "@/lib/tokens/context/load";
import { countTokens } from "@/lib/tokens/estimate";
import { resolveTechniqueFlags } from "@/lib/tokens/flags";
import { readCachedTokens } from "@/lib/tokens/ledger";
import { ensureSummary } from "@/lib/tokens/summary/persist";

const TEMPERATURE = 0.2;
const MAX_OUTPUT_TOKENS = 1200;

export type GenerationFailure = {
  ok: false;
  status: number;
  error: string;
  extra: Record<string, unknown>;
};

export type GenerationStarted = {
  ok: true;
  result: ReturnType<typeof streamText>;
  /** Settles when the PromptTurn and TokenLedger rows are written. */
  persisted: Promise<void>;
  /** The gate's choice. A clarify stream must have its code fences replaced. */
  assistantMode: AssistantMode;
};

export type GenerationOutcome = GenerationFailure | GenerationStarted;

function failure(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
): GenerationFailure {
  return { ok: false, status, error, extra };
}

/**
 * One generate request, from the validated body to a running model stream.
 * The route and the synthetic-candidate script both call this, so a synthetic
 * turn is built, sent, and recorded by exactly the code a real turn uses.
 * The caller has already asserted the session is active and passes it in.
 */
export async function startGeneration(input: {
  sessionId: string;
  session: EngineSession;
  body: GenerateBody;
  persona: Persona | string;
}): Promise<GenerationOutcome> {
  const { sessionId, body } = input;
  const newPrompt = body.prompt;

  const context = await getGenerationContext(sessionId);
  if (!context) return failure(404, "session_not_found");
  const { session, challenge } = context;
  // The first prompt after a bug is injected starts the debugging phase.
  const active = await startDebuggingIfNeeded(input.session, { trigger: "generate" });
  session.phase = active.phase;
  const debugging = session.phase === "debugging";
  if (session.tokensUsed >= session.tokenBudget) {
    return failure(409, "token_budget_exhausted", {
      used: session.tokensUsed,
      budget: session.tokenBudget,
    });
  }

  const language = session.language;
  const flags = resolveTechniqueFlags({
    envValue: process.env.TOKEN_TECHNIQUES,
    override: body.techniqueFlags,
    persona: input.persona,
  });

  // An admin may have switched this session to the mock after a provider error.
  const env: Record<string, string | undefined> = (await sessionUsesMock(sessionId))
    ? { ...process.env, MOCK_AI: "true" }
    : process.env;
  let providerName: ReturnType<typeof resolveProviderName>;
  try {
    providerName = resolveProviderName(env);
  } catch (error) {
    const message =
      error instanceof ProviderConfigError
        ? error.message
        : "The AI provider could not be configured.";
    return failure(503, "provider_not_configured", { message });
  }

  // Everything the request is built from. The summary is refreshed first so
  // the pure builder finds a stored one (at most one refresh per 2 new turns).
  const inputs = await loadContextInputs(sessionId);
  if (flags.rolling_summary) {
    inputs.contextSummary = await ensureSummary(
      sessionId,
      inputs.turns,
      inputs.contextSummary,
    );
  }
  const built = buildContext({
    session: {
      phase: session.phase,
      language,
      lastCodeSent: inputs.lastCodeSent,
      contextSummary: inputs.contextSummary,
    },
    challenge,
    turns: inputs.turns,
    currentCode: body.code ?? session.currentCode,
    lastRun: inputs.lastRun,
    prompt: newPrompt,
    flags,
    provider: providerName,
  });

  const currentCode = body.code ?? session.currentCode;
  const gateChallenge = await loadGateChallenge({
    sessionId,
    challenge,
    language,
    debugging,
    currentCode,
  });
  const gate = classifyPrompt(newPrompt, gateChallenge, session.phase);
  const assistantMode = gate.mode;
  const streamInput = toStreamTextInput(built.messages);
  if (assistantMode !== "full") {
    // One variant per mode; each stays byte-identical across requests.
    const variant = buildSystemPromptForMode(challenge, language, assistantMode);
    streamInput.instructions =
      typeof streamInput.instructions === "string"
        ? variant
        : { ...streamInput.instructions, content: variant };
  }

  let resolved: ResolvedModel;
  try {
    let mockFixture =
      providerName === "mock"
        ? ((await loadMockFixture(challenge.id, language)) ?? undefined)
        : undefined;
    if (mockFixture) {
      // Server-only. The mock reads the editor code itself because diff_context
      // may send only the changed lines.
      mockFixture = { ...mockFixture, currentCode, gate: gateChallenge, assistantMode };
    }
    if (mockFixture && debugging) {
      // Server-only: the mock may answer with the candidate's own fixed code.
      const debugSource = await getDebugMockSource(sessionId);
      if (debugSource) mockFixture = { ...mockFixture, debug: debugSource };
    }
    resolved = getModel({ mockFixture, purpose: "generate" }, env);
  } catch (error) {
    const message =
      error instanceof ProviderConfigError
        ? error.message
        : "The AI provider could not be configured.";
    return failure(503, "provider_not_configured", { message });
  }

  const startedAt = Date.now();
  let resolvePersisted: () => void = () => {};
  let rejectPersisted: (reason: unknown) => void = () => {};
  const persisted = new Promise<void>((resolve, reject) => {
    resolvePersisted = resolve;
    rejectPersisted = reject;
  });
  // Avoid an unhandled rejection if the stream is cancelled before flush.
  persisted.catch(() => {});

  const result = streamText({
    model: resolved.model,
    ...streamInput,
    temperature: TEMPERATURE,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    onError: ({ error }) => {
      console.error("generate: provider error", error);
      rejectPersisted(error);
    },
    onFinish: async (event) => {
      try {
        let responseText = event.text;
        if (assistantMode === "clarify") {
          const guarded = redactClarifyFences(event.text);
          if (guarded.redacted) {
            console.warn(`generate: clarify reply carried code; fences withheld (session ${sessionId})`);
            await db.insert(integrityEvents).values({
              sessionId,
              type: "gate_withheld",
              metadata: { provider: resolved.provider, model: resolved.modelId },
            });
          }
          responseText = guarded.text;
        }
        const usageEstimated =
          event.usage.inputTokens === undefined ||
          event.usage.outputTokens === undefined;
        const promptTokens = event.usage.inputTokens ?? built.promptTokensEstimated;
        const completionTokens =
          event.usage.outputTokens ?? countTokens(responseText);
        const cachedTokens = readCachedTokens(event.usage, event.providerMetadata);
        await persistTurn({
          sessionId,
          phase: session.phase,
          prompt: newPrompt,
          responseText,
          assistantMode,
          codeSnapshot: extractCode(responseText, language) ?? "",
          promptTokens,
          completionTokens,
          cachedTokens,
          latencyMs: Date.now() - startedAt,
          rawTokensEstimated: built.rawTokensEstimated,
          provider: resolved.provider,
          model: resolved.modelId,
          estimatedCostUsd: estimateCostUsd(
            resolved.modelId,
            promptTokens,
            completionTokens,
            cachedTokens,
          ),
          contextStrategy: {
            priorTurns: inputs.turns.length,
            techniques: built.techniques,
            flags,
            notes: built.notes,
            ...(usageEstimated ? { usageEstimated: true } : {}),
          },
          techniques: built.techniques,
          techniqueFlags: flags,
          contextBreakdown: built.contextBreakdown,
          rawBreakdown: built.rawBreakdown,
          hintsShown: body.hints ?? [],
          codeSent: built.codeSent,
        });
        resolvePersisted();
      } catch (error) {
        console.error("generate: failed to persist turn", error);
        rejectPersisted(error);
      }
    },
  });

  return { ok: true, result, persisted, assistantMode };
}
