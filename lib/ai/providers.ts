import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { createMockModel, MOCK_MODEL_ID, MOCK_PROVIDER, type MockFixture } from "./mock";

export const OPENAI_MODEL_ID = "gpt-4o-mini";
export const ANTHROPIC_MODEL_ID = "claude-3-5-haiku-latest";

const providerSchema = z.enum(["openai", "anthropic", "mock"]);
export type ProviderName = z.infer<typeof providerSchema>;

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigError";
  }
}

export function resolveProviderName(
  env: Record<string, string | undefined> = process.env,
): ProviderName {
  const mockFlag = (env.MOCK_AI ?? "").trim().toLowerCase();
  if (mockFlag === "true" || mockFlag === "1") return "mock";
  const parsed = providerSchema.safeParse(
    (env.AI_PROVIDER ?? "openai").trim().toLowerCase(),
  );
  if (!parsed.success) {
    throw new ProviderConfigError(
      `AI_PROVIDER must be one of openai, anthropic, mock. Received "${env.AI_PROVIDER ?? ""}".`,
    );
  }
  return parsed.data;
}

export type ResolvedModel = {
  model: LanguageModel;
  provider: ProviderName;
  modelId: string;
};

/**
 * AI_PROVIDER picks the provider. MOCK_AI=true forces the mock regardless.
 * The mock replays the session's reference solution, so callers must pass a
 * fixture when the resolved provider is "mock".
 */
export function getModel(
  options: { mockFixture?: MockFixture } = {},
  env: Record<string, string | undefined> = process.env,
): ResolvedModel {
  const provider = resolveProviderName(env);
  if (provider === "mock") {
    if (!options.mockFixture) {
      throw new ProviderConfigError("The mock provider needs a fixture.");
    }
    return {
      model: createMockModel(options.mockFixture),
      provider: MOCK_PROVIDER,
      modelId: MOCK_MODEL_ID,
    };
  }
  if (provider === "openai") {
    const apiKey = env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new ProviderConfigError(
        "OPENAI_API_KEY is not set. Add it to .env or set MOCK_AI=true.",
      );
    }
    return {
      model: createOpenAI({ apiKey })(OPENAI_MODEL_ID),
      provider,
      modelId: OPENAI_MODEL_ID,
    };
  }
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new ProviderConfigError(
      "ANTHROPIC_API_KEY is not set. Add it to .env or set MOCK_AI=true.",
    );
  }
  return {
    model: createAnthropic({ apiKey })(ANTHROPIC_MODEL_ID),
    provider,
    modelId: ANTHROPIC_MODEL_ID,
  };
}
