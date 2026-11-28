import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { createMockModel, MOCK_MODEL_ID, MOCK_PROVIDER, type MockFixture } from "./mock";

export const OPENAI_MODEL_ID = "gpt-4o-mini";
export const ANTHROPIC_MODEL_ID = "claude-3-5-haiku-latest";
// gemini-2.5-flash and -flash-lite answer 404 "no longer available to new users" and are
// retired on 2026-12-01; gemini-3.5-flash-lite is the verified, priced replacement for all three roles.
// Checked against the Gemini models list on this key on 2026-11-28 (pnpm demo:check repeats it).
export const GOOGLE_GENERATE_MODEL_ID = "gemini-3.5-flash-lite";
export const GOOGLE_LITE_MODEL_ID = "gemini-3.5-flash-lite";

const providerSchema = z.enum(["openai", "anthropic", "google", "mock"]);
export type ProviderName = z.infer<typeof providerSchema>;

/** What a model call is for. Only Google reads per-purpose model ids from the environment. */
export type ModelPurpose = "generate" | "grade" | "summarize";

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigError";
  }
}

type Env = Record<string, string | undefined>;

export function resolveProviderName(env: Env = process.env): ProviderName {
  const mockFlag = (env.MOCK_AI ?? "").trim().toLowerCase();
  if (mockFlag === "true" || mockFlag === "1") return "mock";
  const parsed = providerSchema.safeParse(
    (env.AI_PROVIDER ?? "openai").trim().toLowerCase(),
  );
  if (!parsed.success) {
    throw new ProviderConfigError(
      `AI_PROVIDER must be one of openai, anthropic, google, mock. Received "${env.AI_PROVIDER ?? ""}".`,
    );
  }
  return parsed.data;
}

/** GOOGLE_GENERATIVE_AI_API_KEY, or GEMINI_API_KEY as an alias. Empty when neither is set. */
export function googleApiKey(env: Env = process.env): string {
  return (env.GOOGLE_GENERATIVE_AI_API_KEY ?? env.GEMINI_API_KEY ?? "").trim();
}

/** The Gemini model id for a purpose: generation, or the cheaper grading and summarizing calls. */
export function googleModelId(purpose: ModelPurpose, env: Env = process.env): string {
  const fromEnv = (value: string | undefined) => (value ?? "").trim();
  if (purpose === "generate") return fromEnv(env.AI_MODEL_GENERATE) || GOOGLE_GENERATE_MODEL_ID;
  if (purpose === "grade") return fromEnv(env.AI_MODEL_GRADE) || GOOGLE_LITE_MODEL_ID;
  return fromEnv(env.AI_MODEL_SUMMARIZE) || GOOGLE_LITE_MODEL_ID;
}

export type ResolvedModel = {
  model: LanguageModel;
  provider: ProviderName;
  modelId: string;
};

/** The configured provider and generation model, without building a client. For health and the landing page. */
export function describeProvider(env: Env = process.env): {
  provider: ProviderName;
  model: string;
  mode: "mock" | "live";
} {
  const provider = resolveProviderName(env);
  if (provider === "mock") return { provider, model: MOCK_MODEL_ID, mode: "mock" };
  if (provider === "google") return { provider, model: googleModelId("generate", env), mode: "live" };
  return {
    provider,
    model: provider === "openai" ? OPENAI_MODEL_ID : ANTHROPIC_MODEL_ID,
    mode: "live",
  };
}

/** "Mock AI" or "Gemini 3.5 Flash Lite", for the landing footer. */
export function modeLabel(env: Env = process.env): string {
  const info = describeProvider(env);
  if (info.provider === "mock") return "Mock AI";
  if (info.provider === "google") {
    const words = info.model.replace(/^gemini-/, "").split("-");
    return `Gemini ${words.map((word) => (/^\d/.test(word) ? word : word[0]?.toUpperCase() + word.slice(1))).join(" ")}`;
  }
  return info.provider === "openai" ? "OpenAI GPT-4o mini" : "Anthropic Claude 3.5 Haiku";
}

/**
 * AI_PROVIDER picks the provider. MOCK_AI=true forces the mock regardless.
 * The mock replays the session's reference solution, so callers must pass a
 * fixture when the resolved provider is "mock".
 */
export function getModel(
  options: { mockFixture?: MockFixture; purpose?: ModelPurpose } = {},
  env: Env = process.env,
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
  if (provider === "google") {
    const apiKey = googleApiKey(env);
    if (!apiKey) {
      throw new ProviderConfigError(
        "GOOGLE_GENERATIVE_AI_API_KEY is not set. Add it to .env or set MOCK_AI=true.",
      );
    }
    const modelId = googleModelId(options.purpose ?? "generate", env);
    return { model: createGoogle({ apiKey })(modelId), provider, modelId };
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