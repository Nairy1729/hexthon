import { describe, expect, it } from "vitest";
import { getModel, ProviderConfigError, resolveProviderName } from "./providers";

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
