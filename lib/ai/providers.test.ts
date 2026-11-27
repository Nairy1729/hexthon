import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  describeProvider,
  getModel,
  googleModelId,
  modeLabel,
  ProviderConfigError,
  resolveProviderName,
} from "./providers";

const fixture = { language: "python" as const, cleanCode: "x", buggyCode: null };

describe("resolveProviderName", () => {
  it("defaults to openai", () => {
    expect(resolveProviderName({})).toBe("openai");
  });

  it("reads AI_PROVIDER", () => {
    expect(resolveProviderName({ AI_PROVIDER: "anthropic" })).toBe("anthropic");
    expect(resolveProviderName({ AI_PROVIDER: "mock" })).toBe("mock");
  });

  it("lets MOCK_AI=true override AI_PROVIDER", () => {
    expect(resolveProviderName({ AI_PROVIDER: "openai", MOCK_AI: "true" })).toBe(
      "mock",
    );
    expect(resolveProviderName({ AI_PROVIDER: "openai", MOCK_AI: "false" })).toBe(
      "openai",
    );
  });

  it("rejects an unknown provider", () => {
    expect(() => resolveProviderName({ AI_PROVIDER: "gemini" })).toThrow(
      ProviderConfigError,
    );
  });
});

describe("getModel", () => {
  it("returns the mock model with a fixture", () => {
    const resolved = getModel({ mockFixture: fixture }, { MOCK_AI: "true" });
    expect(resolved.provider).toBe("mock");
    expect(resolved.modelId).toBe("verdict-mock");
  });

  it("requires a fixture for the mock provider", () => {
    expect(() => getModel({}, { MOCK_AI: "true" })).toThrow(ProviderConfigError);
  });

  it("requires an API key for real providers", () => {
    expect(() => getModel({}, { AI_PROVIDER: "openai" })).toThrow(
      /OPENAI_API_KEY/,
    );
    expect(() => getModel({}, { AI_PROVIDER: "anthropic" })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
  });

  it("builds the configured real models", () => {
    const openai = getModel({}, { AI_PROVIDER: "openai", OPENAI_API_KEY: "k" });
    expect(openai.modelId).toBe("gpt-4o-mini");
    const anthropic = getModel(
      {},
      { AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" },
    );
    expect(anthropic.modelId).toBe("claude-3-5-haiku-latest");
  });
});

describe("google provider", () => {
  const google = { AI_PROVIDER: "google", GOOGLE_GENERATIVE_AI_API_KEY: "k" };

  it("is selectable and needs its key (or the GEMINI_API_KEY alias)", () => {
    expect(resolveProviderName({ AI_PROVIDER: "google" })).toBe("google");
    expect(() => getModel({}, { AI_PROVIDER: "google" })).toThrow(/GOOGLE_GENERATIVE_AI_API_KEY/);
    expect(getModel({}, { AI_PROVIDER: "google", GEMINI_API_KEY: "k" }).provider).toBe("google");
  });

  it("uses the flash model to generate and flash-lite to grade and summarize by default", () => {
    expect(getModel({ purpose: "generate" }, google).modelId).toBe("gemini-3.5-flash-lite");
    expect(getModel({ purpose: "grade" }, google).modelId).toBe("gemini-3.5-flash-lite");
    expect(getModel({ purpose: "summarize" }, google).modelId).toBe("gemini-3.5-flash-lite");
  });

  it("reads model ids from AI_MODEL_GENERATE, AI_MODEL_GRADE and AI_MODEL_SUMMARIZE", () => {
    const env = { ...google, AI_MODEL_GENERATE: "g-1", AI_MODEL_GRADE: "g-2", AI_MODEL_SUMMARIZE: "g-3" };
    expect(googleModelId("generate", env)).toBe("g-1");
    expect(googleModelId("grade", env)).toBe("g-2");
    expect(googleModelId("summarize", env)).toBe("g-3");
  });

  it("describes itself for health and the landing footer", () => {
    expect(describeProvider(google)).toEqual({ provider: "google", model: "gemini-3.5-flash-lite", mode: "live" });
    expect(modeLabel(google)).toBe("Gemini 3.5 Flash Lite");
    expect(modeLabel({ MOCK_AI: "true" })).toBe("Mock AI");
  });
});

describe(".env.example", () => {
  it("holds no API key longer than 20 characters", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
    const keys = lines.filter((line) => /^[A-Z_]*API_KEY\s*=/.test(line));
    expect(keys.length).toBeGreaterThanOrEqual(3);
    for (const line of keys) {
      expect(line.split("=").slice(1).join("=").trim().length).toBeLessThanOrEqual(20);
    }
  });
});

describe("Gemini default models", () => {
  // Regression: gemini-2.5-flash and -flash-lite answer 404 "no longer available to new users",
  // which `pnpm demo:check` caught on a fresh key. Defaults must be current and priced.
  const RETIRED = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];

  it("never defaults to a retired model, for any role", () => {
    for (const purpose of ["generate", "grade", "summarize"] as const) {
      expect(RETIRED).not.toContain(googleModelId(purpose, {}));
    }
  });

  it("prices every default model, so cost is never silently 0", async () => {
    const { MODEL_PRICING } = await import("./pricing");
    for (const purpose of ["generate", "grade", "summarize"] as const) {
      expect(MODEL_PRICING[googleModelId(purpose, {})]).toBeDefined();
    }
  });
});
